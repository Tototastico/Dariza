import { useEffect, useState } from "react";
import { useAuthStore } from "../store/authStore";
import { useParams, useNavigate } from "react-router-dom";
import { Save, Plus, Calculator, FileText } from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { clientsApi, templatesApi, quotesApi, calculateQuote } from "../lib/api";
import { supabase } from "../lib/supabase";

export default function QuoteBuilder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();

  const [clients, setClients] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [laborRates, setLaborRates] = useState<any[]>([]);

  const [formData, setFormData] = useState({
    client_id: "",
    project_name: "",
    project_address: "",
    notes: "",
    internal_notes: "",
    template_id: "",
  });

  const [templateInputs, setTemplateInputs] = useState<any>({});
  const [templateOptions, setTemplateOptions] = useState<any>({});
  const [calculation, setCalculation] = useState<any>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [pdfSettings, setPdfSettings] = useState({
    showBreakdown: true,
    terms:
      "1. Validez del presupuesto: 15 días.\n2. Forma de pago: 50% anticipo, 50% contra entrega.\n3. Tiempo de entrega estimado: 20 días hábiles desde el anticipo.",
  });
  const [showPdfModal, setShowPdfModal] = useState(false);

  useEffect(() => {
    // Load initial data
    const load = async () => {
      const [c, t, { data: lr }] = await Promise.all([
        clientsApi.getAll(),
        templatesApi.getAll(),
        supabase.from("labor_rates").select("*"),
      ]);
      setClients(c);
      setTemplates(t);
      setLaborRates(lr || []);

      // Load existing quote if editing
      if (id) {
        const quote = await quotesApi.getById(parseInt(id));
        setFormData({
          client_id: String(quote.client_id),
          project_name: quote.project_name,
          project_address: quote.project_address || "",
          notes: quote.notes || "",
          internal_notes: quote.internal_notes || "",
          template_id: "",
        });
        setCalculation({
          items: quote.items || [],
          labor: quote.labor || [],
          summary: {
            extras_pct: quote.extras_pct,
            margin_pct: quote.margin_pct,
            materialsCost: 0,
            laborCost: 0,
            extrasCost: 0,
            totalCost: quote.total_cost,
            marginCost: 0,
            finalPrice: quote.final_price,
          },
        });
      }
    };
    load();
  }, [id]);

  const handleCalculate = async () => {
    if (!formData.template_id) return alert("Seleccione una plantilla");
    setIsCalculating(true);
    try {
      const template = await templatesApi.getById(parseInt(formData.template_id));

      // Inject labor rates into template labor rules
      const templateWithRates = {
        ...template,
        labor: (template.labor || []).map((rule: any) => ({
          ...rule,
          hourly_rate: laborRates.find((r) => r.role_name === rule.role_name)?.rate_per_hour || 0,
        })),
      };

      const result = calculateQuote(templateWithRates, templateInputs, templateOptions);
      setCalculation(result);
    } catch (e) {
      console.error(e);
      alert("Error al calcular");
    } finally {
      setIsCalculating(false);
    }
  };

  const handleSave = async () => {
    if (!formData.client_id || !formData.project_name || !calculation) {
      return alert("Faltan datos requeridos: cliente, nombre de obra y cálculo.");
    }
    if (!user) return;
    setIsSaving(true);
    try {
      const quoteData = {
        client_id: parseInt(formData.client_id),
        project_name: formData.project_name,
        project_address: formData.project_address || null,
        notes: formData.notes || null,
        internal_notes: formData.internal_notes || null,
        extras_pct: calculation.summary.extras_pct,
        freight_cost: 0,
        margin_pct: calculation.summary.margin_pct,
        total_cost: calculation.summary.totalCost,
        final_price: calculation.summary.finalPrice,
      };

      // Clean items: remove nested product object
      const cleanItems = (calculation.items || []).map((item: any) => ({
        product_id: item.product_id,
        calculated_qty: item.calculated_qty,
        adjusted_qty: item.adjusted_qty,
        unit_cost: item.unit_cost,
        is_override: item.is_override || false,
      }));

      const cleanLabor = (calculation.labor || []).map((l: any) => ({
        role_name: l.role_name,
        calculated_hours: l.calculated_hours,
        adjusted_hours: l.adjusted_hours,
        hourly_rate: l.hourly_rate,
      }));

      if (id) {
        await quotesApi.update(parseInt(id), quoteData, cleanItems, cleanLabor, user.id);
      } else {
        await quotesApi.create(quoteData, cleanItems, cleanLabor, user.id);
      }
      navigate("/quotes");
    } catch (e) {
      console.error(e);
      alert("Error al guardar el presupuesto");
    } finally {
      setIsSaving(false);
    }
  };

  const generatePDF = () => {
    if (!calculation) return;
    const doc = new jsPDF();
    const client = clients.find((c) => c.id.toString() === formData.client_id);

    doc.setFillColor(20, 20, 20);
    doc.rect(0, 0, 210, 40, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(24);
    doc.setFont("helvetica", "bold");
    doc.text("DARIZA", 14, 25);
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text("HERRERÍA ESPECIALIZADA", 14, 32);

    doc.setTextColor(0, 0, 0);
    doc.setFontSize(20);
    doc.text("Presupuesto", 14, 55);
    doc.setFontSize(12);
    doc.text(`Obra: ${formData.project_name}`, 14, 65);
    doc.text(`Cliente: ${client?.name || ""}`, 14, 73);
    doc.text(`Fecha: ${new Date().toLocaleDateString("es-AR")}`, 14, 81);

    let startY = 95;

    if (formData.notes) {
      doc.text("Descripción del Trabajo:", 14, startY);
      doc.setFontSize(10);
      doc.text(formData.notes, 14, startY + 6, { maxWidth: 180 });
      startY += 20;
    }

    if (pdfSettings.showBreakdown && calculation.items?.length > 0) {
      autoTable(doc, {
        startY,
        head: [["Descripción", "Cantidad", "Unidad"]],
        body: calculation.items.map((item: any) => [
          item.product_name,
          item.adjusted_qty,
          item.unit,
        ]),
        theme: "striped",
        headStyles: { fillColor: [245, 158, 11] },
      });
      startY = (doc as any).lastAutoTable.finalY + 15;
    }

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text(
      `Total: $${(calculation.summary.finalPrice || 0).toLocaleString("es-AR")}`,
      14,
      startY
    );

    if (pdfSettings.terms) {
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text("Términos y Condiciones:", 14, startY + 20);
      doc.setFontSize(9);
      doc.setTextColor(100, 100, 100);
      doc.text(pdfSettings.terms, 14, startY + 26, { maxWidth: 180 });
    }

    doc.save(`Presupuesto_${formData.project_name}.pdf`);
    setShowPdfModal(false);
  };

  const selectedTemplate = templates.find((t) => t.id.toString() === formData.template_id);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-20">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">
          {id ? "Editar Presupuesto" : "Nuevo Presupuesto"}
        </h1>
        <div className="flex space-x-3">
          {calculation && (
            <button
              onClick={() => setShowPdfModal(true)}
              className="bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded-lg flex items-center space-x-2 hover:bg-gray-50"
            >
              <FileText size={20} />
              <span>Generar PDF</span>
            </button>
          )}
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="bg-amber-500 text-white px-4 py-2 rounded-lg flex items-center space-x-2 hover:bg-amber-600 disabled:opacity-50"
          >
            <Save size={20} />
            <span>{isSaving ? "Guardando..." : "Guardar"}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
            <h2 className="text-lg font-semibold border-b pb-2">Datos Generales</h2>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Cliente *</label>
              <select
                value={formData.client_id}
                onChange={(e) => setFormData({ ...formData, client_id: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
              >
                <option value="">Seleccionar cliente...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nombre de Obra *</label>
              <input
                type="text"
                value={formData.project_name}
                onChange={(e) => setFormData({ ...formData, project_name: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
                placeholder="Ej: Rejas frente casa"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Dirección Obra</label>
              <input
                type="text"
                value={formData.project_address}
                onChange={(e) => setFormData({ ...formData, project_address: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Template Calculator */}
          <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
            <h2 className="text-lg font-semibold border-b pb-2">Cálculo Automático</h2>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Plantilla Base</label>
              <select
                value={formData.template_id}
                onChange={(e) => {
                  setFormData({ ...formData, template_id: e.target.value });
                  setTemplateInputs({});
                  setTemplateOptions({});
                }}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
              >
                <option value="">Seleccionar plantilla...</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>

            {selectedTemplate && (
              <div className="space-y-4 mt-4">
                {selectedTemplate.inputs_schema?.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-sm font-medium text-gray-900">Medidas</h3>
                    {selectedTemplate.inputs_schema.map((input: any) => (
                      <div key={input.name}>
                        <label className="block text-xs text-gray-500 mb-1">{input.label}</label>
                        <input
                          type="number"
                          step="0.01"
                          value={templateInputs[input.name] ?? input.default ?? ""}
                          onChange={(e) =>
                            setTemplateInputs({
                              ...templateInputs,
                              [input.name]: parseFloat(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 border rounded-lg text-sm"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {selectedTemplate.options_schema?.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-sm font-medium text-gray-900">Opciones</h3>
                    {selectedTemplate.options_schema.map((opt: any) => (
                      <label key={opt.name} className="flex items-center space-x-2 text-sm">
                        <input
                          type="checkbox"
                          checked={templateOptions[opt.name] ?? opt.default ?? false}
                          onChange={(e) =>
                            setTemplateOptions({
                              ...templateOptions,
                              [opt.name]: e.target.checked,
                            })
                          }
                          className="rounded text-amber-600 focus:ring-amber-500"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                )}

                <button
                  onClick={handleCalculate}
                  disabled={isCalculating}
                  className="w-full bg-slate-900 text-white py-2 rounded-lg flex items-center justify-center space-x-2 hover:bg-slate-800 disabled:opacity-50"
                >
                  <Calculator size={18} />
                  <span>{isCalculating ? "Calculando..." : "Calcular Materiales"}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-2 space-y-6">
          {calculation ? (
            <>
              {/* Materials Table */}
              <div className="bg-white rounded-xl shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center">
                  <h2 className="text-lg font-semibold text-gray-900">Materiales e Insumos</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-gray-50 text-gray-600">
                      <tr>
                        <th className="px-6 py-3 font-medium">Descripción</th>
                        <th className="px-6 py-3 font-medium w-24">Cant.</th>
                        <th className="px-6 py-3 font-medium">Unidad</th>
                        <th className="px-6 py-3 font-medium">Costo Unit.</th>
                        <th className="px-6 py-3 font-medium">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {calculation.items?.map((item: any, idx: number) => (
                        <tr key={idx} className={item.is_override ? "bg-yellow-50" : ""}>
                          <td className="px-6 py-3 font-medium text-gray-900">{item.product_name}</td>
                          <td className="px-6 py-3">
                            <input
                              type="number"
                              value={item.adjusted_qty}
                              onChange={(e) => {
                                const newItems = [...calculation.items];
                                newItems[idx] = {
                                  ...newItems[idx],
                                  adjusted_qty: parseFloat(e.target.value) || 0,
                                  is_override: true,
                                  total_cost: (parseFloat(e.target.value) || 0) * newItems[idx].unit_cost,
                                };
                                const materialsCost = newItems.reduce((sum, i) => sum + i.total_cost, 0);
                                const laborCost = calculation.summary.laborCost;
                                const extrasCost = (materialsCost + laborCost) * (calculation.summary.extras_pct / 100);
                                const totalCost = materialsCost + laborCost + extrasCost;
                                const marginCost = totalCost * (calculation.summary.margin_pct / 100);
                                setCalculation({
                                  ...calculation,
                                  items: newItems,
                                  summary: { ...calculation.summary, materialsCost, extrasCost, totalCost, marginCost, finalPrice: totalCost + marginCost },
                                });
                              }}
                              className="w-full px-2 py-1 border rounded text-sm"
                            />
                          </td>
                          <td className="px-6 py-3 text-gray-600">{item.unit}</td>
                          <td className="px-6 py-3 text-gray-600">${(item.unit_cost || 0).toLocaleString("es-AR")}</td>
                          <td className="px-6 py-3 font-medium text-gray-900">
                            ${((item.adjusted_qty || 0) * (item.unit_cost || 0)).toLocaleString("es-AR")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Labor Table */}
              <div className="bg-white rounded-xl shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100">
                  <h2 className="text-lg font-semibold text-gray-900">Mano de Obra</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-gray-50 text-gray-600">
                      <tr>
                        <th className="px-6 py-3 font-medium">Rol</th>
                        <th className="px-6 py-3 font-medium w-24">Horas</th>
                        <th className="px-6 py-3 font-medium">Tarifa/hr</th>
                        <th className="px-6 py-3 font-medium">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {calculation.labor?.map((l: any, idx: number) => (
                        <tr key={idx}>
                          <td className="px-6 py-3 font-medium text-gray-900">{l.role_name}</td>
                          <td className="px-6 py-3">
                            <input
                              type="number"
                              value={l.adjusted_hours}
                              onChange={(e) => {
                                const newLabor = [...calculation.labor];
                                newLabor[idx] = {
                                  ...newLabor[idx],
                                  adjusted_hours: parseFloat(e.target.value) || 0,
                                  total_cost: (parseFloat(e.target.value) || 0) * newLabor[idx].hourly_rate,
                                };
                                const laborCost = newLabor.reduce((sum, i) => sum + i.total_cost, 0);
                                const materialsCost = calculation.summary.materialsCost;
                                const extrasCost = (materialsCost + laborCost) * (calculation.summary.extras_pct / 100);
                                const totalCost = materialsCost + laborCost + extrasCost;
                                const marginCost = totalCost * (calculation.summary.margin_pct / 100);
                                setCalculation({
                                  ...calculation,
                                  labor: newLabor,
                                  summary: { ...calculation.summary, laborCost, extrasCost, totalCost, marginCost, finalPrice: totalCost + marginCost },
                                });
                              }}
                              className="w-full px-2 py-1 border rounded text-sm"
                            />
                          </td>
                          <td className="px-6 py-3 text-gray-600">${(l.hourly_rate || 0).toLocaleString("es-AR")}</td>
                          <td className="px-6 py-3 font-medium text-gray-900">
                            ${((l.adjusted_hours || 0) * (l.hourly_rate || 0)).toLocaleString("es-AR")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Summary */}
              <div className="bg-slate-900 text-white rounded-xl shadow-sm p-6">
                <h2 className="text-lg font-semibold mb-4 border-b border-slate-700 pb-2">Resumen y Cierre</h2>
                <div className="grid grid-cols-2 gap-x-8 gap-y-4 text-sm">
                  <div className="flex justify-between text-slate-300">
                    <span>Costo Materiales:</span>
                    <span>${(calculation.summary.materialsCost || 0).toLocaleString("es-AR")}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>Costo Mano de Obra:</span>
                    <span>${(calculation.summary.laborCost || 0).toLocaleString("es-AR")}</span>
                  </div>
                  <div className="flex justify-between items-center text-slate-300">
                    <span className="flex items-center space-x-2">
                      <span>Extras/Imprevistos</span>
                      <input
                        type="number"
                        value={calculation.summary.extras_pct}
                        onChange={(e) => {
                          const pct = parseFloat(e.target.value) || 0;
                          const extrasCost = (calculation.summary.materialsCost + calculation.summary.laborCost) * (pct / 100);
                          const totalCost = calculation.summary.materialsCost + calculation.summary.laborCost + extrasCost;
                          const marginCost = totalCost * (calculation.summary.margin_pct / 100);
                          setCalculation({ ...calculation, summary: { ...calculation.summary, extras_pct: pct, extrasCost, totalCost, marginCost, finalPrice: totalCost + marginCost } });
                        }}
                        className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-right"
                      />
                      <span>%</span>
                    </span>
                    <span>${(calculation.summary.extrasCost || 0).toLocaleString("es-AR")}</span>
                  </div>
                  <div className="flex justify-between items-center text-slate-300">
                    <span className="flex items-center space-x-2">
                      <span>Margen Ganancia</span>
                      <input
                        type="number"
                        value={calculation.summary.margin_pct}
                        onChange={(e) => {
                          const pct = parseFloat(e.target.value) || 0;
                          const marginCost = (calculation.summary.totalCost || 0) * (pct / 100);
                          setCalculation({ ...calculation, summary: { ...calculation.summary, margin_pct: pct, marginCost, finalPrice: (calculation.summary.totalCost || 0) + marginCost } });
                        }}
                        className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-right"
                      />
                      <span>%</span>
                    </span>
                    <span>${(calculation.summary.marginCost || 0).toLocaleString("es-AR")}</span>
                  </div>
                  <div className="col-span-2 border-t border-slate-700 pt-4 mt-2 flex justify-between items-center text-lg font-bold">
                    <span>Precio Final Sugerido:</span>
                    <span className="text-emerald-400">
                      ${(calculation.summary.finalPrice || 0).toLocaleString("es-AR")}
                    </span>
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Notas para el cliente (Visibles en PDF)
                  </label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
                    rows={3}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Notas internas (Privadas)
                  </label>
                  <textarea
                    value={formData.internal_notes}
                    onChange={(e) => setFormData({ ...formData, internal_notes: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500 bg-yellow-50"
                    rows={2}
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white rounded-xl shadow-sm p-12 flex flex-col items-center justify-center text-gray-400 border-2 border-dashed border-gray-200">
              <Calculator size={48} className="mb-4 text-gray-300" />
              <p className="text-lg font-medium text-gray-500">Aún no hay cálculos</p>
              <p className="text-sm">Seleccione una plantilla y presione "Calcular Materiales"</p>
            </div>
          )}
        </div>
      </div>

      {/* PDF Modal */}
      {showPdfModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md">
            <h2 className="text-xl font-bold mb-4">Opciones de PDF</h2>
            <div className="space-y-4">
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={pdfSettings.showBreakdown}
                  onChange={(e) => setPdfSettings({ ...pdfSettings, showBreakdown: e.target.checked })}
                  className="rounded text-amber-600 focus:ring-amber-500"
                />
                <span>Mostrar desglose de materiales</span>
              </label>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Términos y Condiciones</label>
                <textarea
                  value={pdfSettings.terms}
                  onChange={(e) => setPdfSettings({ ...pdfSettings, terms: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
                  rows={4}
                />
              </div>
            </div>
            <div className="flex justify-end space-x-3 mt-6">
              <button onClick={() => setShowPdfModal(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
                Cancelar
              </button>
              <button onClick={generatePDF} className="px-4 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600">
                Descargar PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
