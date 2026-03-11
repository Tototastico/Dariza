import { useEffect, useState, useCallback } from "react";
import { useAuthStore } from "../store/authStore";
import { useParams, useNavigate } from "react-router-dom";
import {
  Save, Plus, Calculator, FileText, Trash2, X, ChevronDown, ChevronUp, Search
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { clientsApi, templatesApi, quotesApi, calculateQuote } from "../lib/api";
import { supabase } from "../lib/supabase";

// ── helpers ──────────────────────────────────────────────────
const recalcSummary = (items: any[], labor: any[], extras_pct: number, margin_pct: number) => {
  const materialsCost = items.reduce((s, i) => s + (i.adjusted_qty || 0) * (i.unit_cost || 0), 0);
  const laborCost = labor.reduce((s, l) => s + (l.adjusted_hours || 0) * (l.hourly_rate || 0), 0);
  const extrasCost = (materialsCost + laborCost) * (extras_pct / 100);
  const totalCost = materialsCost + laborCost + extrasCost;
  const marginCost = totalCost * (margin_pct / 100);
  return { materialsCost, laborCost, extrasCost, totalCost, marginCost, finalPrice: totalCost + marginCost, extras_pct, margin_pct };
};

// ── component ─────────────────────────────────────────────────
export default function QuoteBuilder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();

  // catalogue data
  const [clients, setClients] = useState<any[]>([]);
  const [allProducts, setAllProducts] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [laborRates, setLaborRates] = useState<any[]>([]);

  // form
  const [clientSearch, setClientSearch] = useState("");
  const [clientMode, setClientMode] = useState<"select" | "free">("select"); // select existing or type free
  const [freeClientName, setFreeClientName] = useState("");
  const [showClientDropdown, setShowClientDropdown] = useState(false);

  const [formData, setFormData] = useState({
    client_id: "",
    project_name: "",
    project_address: "",
    notes: "",
    internal_notes: "",
    template_id: "none",
  });

  const [templateInputs, setTemplateInputs] = useState<any>({});
  const [templateOptions, setTemplateOptions] = useState<any>({});

  // calculation state
  const [items, setItems] = useState<any[]>([]);
  const [labor, setLabor] = useState<any[]>([]);
  const [summary, setSummary] = useState({ materialsCost: 0, laborCost: 0, extrasCost: 0, totalCost: 0, marginCost: 0, finalPrice: 0, extras_pct: 10, margin_pct: 30 });
  const [hasCalculation, setHasCalculation] = useState(false);

  // add-item modals
  const [showAddItem, setShowAddItem] = useState(false);
  const [showAddLabor, setShowAddLabor] = useState(false);
  const [showCreateProduct, setShowCreateProduct] = useState(false);
  const [newItemSearch, setNewItemSearch] = useState("");
  const [newItem, setNewItem] = useState({ product_id: "", product_name: "", unit: "un", unit_cost: 0, adjusted_qty: 1 });
  const [newLaborRow, setNewLaborRow] = useState({ role_name: "", hourly_rate: 0, adjusted_hours: 1 });
  const [newProduct, setNewProduct] = useState({ name: "", unit: "un", current_price: 0, category: "" });

  // client inline-create
  const [showCreateClient, setShowCreateClient] = useState(false);
  const [newClient, setNewClient] = useState({ name: "", contact: "", cuit: "", address: "" });

  const [isCalculating, setIsCalculating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // pdf
  const [pdfSettings, setPdfSettings] = useState({
    showBreakdown: true,
    terms: "1. Validez del presupuesto: 15 días.\n2. Forma de pago: 50% anticipo, 50% contra entrega.\n3. Tiempo de entrega estimado: 20 días hábiles desde el anticipo.",
  });
  const [showPdfModal, setShowPdfModal] = useState(false);

  // ── load data ─────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      const [c, t, { data: lr }, { data: prods }] = await Promise.all([
        clientsApi.getAll(),
        templatesApi.getAll(),
        supabase.from("labor_rates").select("*"),
        supabase.from("products").select("*").order("name"),
      ]);
      setClients(c);
      setTemplates(t);
      setLaborRates(lr || []);
      setAllProducts(prods || []);

      if (id) {
        const quote = await quotesApi.getById(parseInt(id));
        setFormData({
          client_id: quote.client_id ? String(quote.client_id) : "",
          project_name: quote.project_name,
          project_address: quote.project_address || "",
          notes: quote.notes || "",
          internal_notes: quote.internal_notes || "",
          template_id: "none",
        });

        // Restore client: either from list or free-text
        if (quote.client_id) {
          const cl = c.find((x: any) => String(x.id) === String(quote.client_id));
          if (cl) {
            setClientMode("select");
            setClientSearch(cl.name);
          }
        } else {
          // Free-text client
          const freeName = quote.client_name_free || quote.client_name || "";
          setClientMode("free");
          setFreeClientName(freeName);
        }

        const qItems = (quote.items || []).map((i: any) => ({
          ...i,
          product_name: i.product_name || i.product_name_free || "Item",
          unit: i.unit || "un",
          unit_cost: i.unit_cost || 0,
          adjusted_qty: i.adjusted_qty || 0,
          calculated_qty: i.calculated_qty || i.adjusted_qty || 0,
        }));
        const qLabor = (quote.labor || []).map((l: any) => ({
          ...l,
          role_name: l.role_name || "",
          hourly_rate: l.hourly_rate || 0,
          adjusted_hours: l.adjusted_hours || 0,
          calculated_hours: l.calculated_hours || l.adjusted_hours || 0,
        }));
        setItems(qItems);
        setLabor(qLabor);
        setSummary(recalcSummary(qItems, qLabor, quote.extras_pct || 10, quote.margin_pct || 30));
        setHasCalculation(true);
      }
    };
    load();
  }, [id]);

  // update summary whenever items/labor change
  const updateSummary = useCallback((newItems: any[], newLabor: any[], ep = summary.extras_pct, mp = summary.margin_pct) => {
    setSummary(recalcSummary(newItems, newLabor, ep, mp));
  }, [summary.extras_pct, summary.margin_pct]);

  // ── template calculation ──────────────────────────────────
  const handleCalculate = async () => {
    if (!formData.template_id || formData.template_id === "none") {
      // "no template" → just open blank calculation
      setItems([]);
      setLabor([]);
      setSummary(recalcSummary([], [], 10, 30));
      setHasCalculation(true);
      return;
    }
    setIsCalculating(true);
    try {
      const template = await templatesApi.getById(parseInt(formData.template_id));
      const templateWithRates = {
        ...template,
        labor: (template.labor || []).map((rule: any) => ({
          ...rule,
          hourly_rate: laborRates.find((r) => r.role_name === rule.role_name)?.rate_per_hour || 0,
        })),
      };
      const result = calculateQuote(templateWithRates, templateInputs, templateOptions);
      setItems(result.items);
      setLabor(result.labor);
      setSummary(result.summary);
      setHasCalculation(true);
    } catch (e) {
      console.error(e);
      alert("Error al calcular");
    } finally {
      setIsCalculating(false);
    }
  };

  // ── item editing ──────────────────────────────────────────
  const updateItem = (idx: number, field: string, val: any) => {
    const next = items.map((it, i) => i === idx ? { ...it, [field]: val, is_override: true } : it);
    setItems(next);
    updateSummary(next, labor);
  };

  const removeItem = (idx: number) => {
    const next = items.filter((_, i) => i !== idx);
    setItems(next);
    updateSummary(next, labor);
  };

  const updateLabor = (idx: number, field: string, val: any) => {
    const next = labor.map((l, i) => i === idx ? { ...l, [field]: val } : l);
    setLabor(next);
    updateSummary(items, next);
  };

  const removeLabor = (idx: number) => {
    const next = labor.filter((_, i) => i !== idx);
    setLabor(next);
    updateSummary(items, next);
  };

  // ── add item from catalogue ───────────────────────────────
  const filteredProducts = allProducts.filter(p =>
    p.name.toLowerCase().includes(newItemSearch.toLowerCase()) ||
    (p.category || "").toLowerCase().includes(newItemSearch.toLowerCase())
  );

  const confirmAddItem = () => {
    if (!newItem.product_name) return;
    const next = [...items, {
      product_id: newItem.product_id || null,
      product_name: newItem.product_name,
      unit: newItem.unit,
      unit_cost: newItem.unit_cost,
      adjusted_qty: newItem.adjusted_qty,
      calculated_qty: newItem.adjusted_qty,
      is_override: false,
    }];
    setItems(next);
    updateSummary(next, labor);
    setNewItem({ product_id: "", product_name: "", unit: "un", unit_cost: 0, adjusted_qty: 1 });
    setNewItemSearch("");
    setShowAddItem(false);
  };

  const confirmAddLabor = () => {
    if (!newLaborRow.role_name) return;
    const next = [...labor, { ...newLaborRow, calculated_hours: newLaborRow.adjusted_hours }];
    setLabor(next);
    updateSummary(items, next);
    setNewLaborRow({ role_name: "", hourly_rate: 0, adjusted_hours: 1 });
    setShowAddLabor(false);
  };

  // ── create product on the fly ─────────────────────────────
  const handleCreateProduct = async () => {
    if (!newProduct.name) return;
    const { data, error } = await supabase.from("products").insert({
      name: newProduct.name,
      unit: newProduct.unit,
      current_price: newProduct.current_price,
      category: newProduct.category || null,
    }).select().single();
    if (error) { alert("Error creando producto: " + error.message); return; }
    setAllProducts(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
    // pre-fill the add-item form
    setNewItem({ product_id: data.id, product_name: data.name, unit: data.unit, unit_cost: data.current_price, adjusted_qty: 1 });
    setNewProduct({ name: "", unit: "un", current_price: 0, category: "" });
    setShowCreateProduct(false);
    setShowAddItem(true);
  };

  // ── create client on the fly ──────────────────────────────
  const handleCreateClient = async () => {
    if (!newClient.name) return;
    try {
      const created = await clientsApi.create(newClient);
      setClients(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setFormData(f => ({ ...f, client_id: String(created.id) }));
      setClientSearch(created.name);
      setNewClient({ name: "", contact: "", cuit: "", address: "" });
      setShowCreateClient(false);
    } catch (e: any) {
      alert("Error: " + e.message);
    }
  };

  // ── save ──────────────────────────────────────────────────
  const handleSave = async () => {
    const clientId = formData.client_id || null;
    const clientName = clientMode === "free" ? freeClientName : (clients.find(c => String(c.id) === formData.client_id)?.name || "");
    if (!clientName && !clientId) return alert("Falta el cliente");
    if (!formData.project_name) return alert("Falta el nombre de la obra");
    if (!hasCalculation) return alert("Primero calculá o iniciá el presupuesto (clic en Calcular)");
    if (!user) return;
    setIsSaving(true);
    try {
      const quoteData: any = {
        project_name: formData.project_name,
        project_address: formData.project_address || null,
        notes: formData.notes || null,
        internal_notes: formData.internal_notes || null,
        extras_pct: summary.extras_pct,
        freight_cost: 0,
        margin_pct: summary.margin_pct,
        total_cost: summary.totalCost,
        final_price: summary.finalPrice,
        client_name_free: clientMode === "free" ? freeClientName : null,
      };
      if (clientId) quoteData.client_id = parseInt(clientId);

      const cleanItems = items.map(it => ({
        product_id: it.product_id || null,
        product_name_free: it.product_id ? null : (it.product_name || null),
        unit: it.unit || 'un',
        calculated_qty: it.calculated_qty || it.adjusted_qty,
        adjusted_qty: it.adjusted_qty,
        unit_cost: it.unit_cost,
        is_override: it.is_override || false,
      }));
      const cleanLabor = labor.map(l => ({
        role_name: l.role_name,
        calculated_hours: l.calculated_hours || l.adjusted_hours,
        adjusted_hours: l.adjusted_hours,
        hourly_rate: l.hourly_rate,
      }));

      if (id) {
        await quotesApi.update(parseInt(id), quoteData, cleanItems, cleanLabor, user.id);
      } else {
        await quotesApi.create(quoteData, cleanItems, cleanLabor, user.id);
      }
      navigate("/quotes");
    } catch (e: any) {
      console.error(e);
      alert("Error al guardar: " + e.message);
    } finally {
      setIsSaving(false);
    }
  };

  // ── PDF ───────────────────────────────────────────────────
  const generatePDF = () => {
    const doc = new jsPDF();
    const clientName = clientMode === "free"
      ? freeClientName
      : (clients.find(c => String(c.id) === formData.client_id)?.name || "");

    // Header
    doc.setFillColor(20, 20, 20);
    doc.rect(0, 0, 210, 40, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(24);
    doc.setFont("helvetica", "bold");
    doc.text("DARIZA", 14, 25);
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text("HERRERÍA ESPECIALIZADA", 14, 32);

    // Info
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("Presupuesto", 14, 55);
    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.text(`Obra: ${formData.project_name}`, 14, 65);
    doc.text(`Cliente: ${clientName}`, 14, 72);
    if (formData.project_address) doc.text(`Dirección: ${formData.project_address}`, 14, 79);
    doc.text(`Fecha: ${new Date().toLocaleDateString("es-AR")}`, 14, formData.project_address ? 86 : 79);

    let startY = formData.project_address ? 98 : 92;

    if (formData.notes) {
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      doc.text("Descripción:", 14, startY);
      doc.setFont("helvetica", "normal");
      doc.text(formData.notes, 14, startY + 6, { maxWidth: 180 });
      startY += 18;
    }

    if (pdfSettings.showBreakdown && items.length > 0) {
      autoTable(doc, {
        startY,
        head: [["Descripción", "Cantidad", "Unidad", "P. Unit.", "Subtotal"]],
        body: items.map((item: any) => [
          item.product_name,
          item.adjusted_qty.toLocaleString("es-AR"),
          item.unit,
          `$${(item.unit_cost || 0).toLocaleString("es-AR")}`,
          `$${((item.adjusted_qty || 0) * (item.unit_cost || 0)).toLocaleString("es-AR")}`,
        ]),
        theme: "striped",
        headStyles: { fillColor: [245, 158, 11] },
        styles: { fontSize: 9 },
      });
      startY = (doc as any).lastAutoTable.finalY + 10;
    }

    // Total
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.text(`PRECIO TOTAL: $${(summary.finalPrice || 0).toLocaleString("es-AR")}`, 14, startY);

    if (pdfSettings.terms) {
      startY += 14;
      doc.setFontSize(9);
      doc.setFont("helvetica", "bold");
      doc.text("Términos y Condiciones:", 14, startY);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(100, 100, 100);
      doc.text(pdfSettings.terms, 14, startY + 5, { maxWidth: 180 });
    }

    doc.save(`Presupuesto_${formData.project_name}.pdf`);
    setShowPdfModal(false);
  };

  const selectedTemplate = templates.find(t => t.id.toString() === formData.template_id);

  // ── filtered clients for search ──────────────────────────
  const filteredClients = clients.filter(c =>
    c.name.toLowerCase().includes(clientSearch.toLowerCase())
  );

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-20">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">
          {id ? "Editar Presupuesto" : "Nuevo Presupuesto"}
        </h1>
        <div className="flex space-x-3">
          {hasCalculation && (
            <button onClick={() => setShowPdfModal(true)}
              className="bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded-lg flex items-center space-x-2 hover:bg-gray-50">
              <FileText size={20} />
              <span>Generar PDF</span>
            </button>
          )}
          <button onClick={handleSave} disabled={isSaving}
            className="bg-amber-500 text-white px-4 py-2 rounded-lg flex items-center space-x-2 hover:bg-amber-600 disabled:opacity-50">
            <Save size={20} />
            <span>{isSaving ? "Guardando..." : "Guardar"}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ── Left column ── */}
        <div className="lg:col-span-1 space-y-6">

          {/* General data */}
          <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
            <h2 className="text-lg font-semibold border-b pb-2">Datos Generales</h2>

            {/* Client field */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-sm font-medium text-gray-700">Cliente *</label>
                <button onClick={() => setClientMode(m => m === "select" ? "free" : "select")}
                  className="text-xs text-amber-600 hover:underline">
                  {clientMode === "select" ? "Escribir libremente" : "Seleccionar de lista"}
                </button>
              </div>

              {clientMode === "select" ? (
                <div className="relative">
                  <input
                    type="text"
                    value={clientSearch}
                    placeholder="Buscar cliente..."
                    onFocus={() => setShowClientDropdown(true)}
                    onChange={e => { setClientSearch(e.target.value); setShowClientDropdown(true); setFormData(f => ({ ...f, client_id: "" })); }}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
                  />
                  {showClientDropdown && (
                    <div className="absolute z-20 w-full bg-white border rounded-lg shadow-lg mt-1 max-h-52 overflow-y-auto">
                      {filteredClients.map(c => (
                        <button key={c.id} type="button"
                          className="w-full text-left px-3 py-2 hover:bg-amber-50 text-sm"
                          onClick={() => { setFormData(f => ({ ...f, client_id: String(c.id) })); setClientSearch(c.name); setShowClientDropdown(false); }}>
                          {c.name}
                        </button>
                      ))}
                      <button type="button"
                        className="w-full text-left px-3 py-2 text-amber-600 font-medium hover:bg-amber-50 text-sm border-t flex items-center space-x-1"
                        onClick={() => { setShowClientDropdown(false); setShowCreateClient(true); }}>
                        <Plus size={14} /> <span>Crear cliente nuevo</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <input type="text" value={freeClientName} placeholder="Nombre del cliente"
                  onChange={e => setFreeClientName(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nombre de Obra *</label>
              <input type="text" value={formData.project_name}
                onChange={e => setFormData({ ...formData, project_name: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
                placeholder="Ej: Rejas frente casa" />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Dirección Obra</label>
              <input type="text" value={formData.project_address}
                onChange={e => setFormData({ ...formData, project_address: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
            </div>
          </div>

          {/* Template / Calculation */}
          <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
            <h2 className="text-lg font-semibold border-b pb-2">Cálculo</h2>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Plantilla Base</label>
              <select value={formData.template_id}
                onChange={e => { setFormData({ ...formData, template_id: e.target.value }); setTemplateInputs({}); setTemplateOptions({}); }}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500">
                <option value="none">— Ninguna (manual) —</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>

            {selectedTemplate && (
              <div className="space-y-3">
                {selectedTemplate.inputs_schema?.map((input: any) => (
                  <div key={input.name}>
                    <label className="block text-xs text-gray-500 mb-1">{input.label}</label>
                    <input type="number" step="0.01"
                      value={templateInputs[input.name] ?? input.default ?? ""}
                      onChange={e => setTemplateInputs({ ...templateInputs, [input.name]: parseFloat(e.target.value) })}
                      className="w-full px-3 py-2 border rounded-lg text-sm" />
                  </div>
                ))}
                {selectedTemplate.options_schema?.map((opt: any) => (
                  <label key={opt.name} className="flex items-center space-x-2 text-sm">
                    <input type="checkbox"
                      checked={templateOptions[opt.name] ?? opt.default ?? false}
                      onChange={e => setTemplateOptions({ ...templateOptions, [opt.name]: e.target.checked })}
                      className="rounded text-amber-600 focus:ring-amber-500" />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            )}

            <button onClick={handleCalculate} disabled={isCalculating}
              className="w-full bg-slate-900 text-white py-2 rounded-lg flex items-center justify-center space-x-2 hover:bg-slate-800 disabled:opacity-50">
              <Calculator size={18} />
              <span>{isCalculating ? "Calculando..." : formData.template_id === "none" ? "Iniciar presupuesto en blanco" : "Calcular Materiales"}</span>
            </button>
          </div>
        </div>

        {/* ── Right column ── */}
        <div className="lg:col-span-2 space-y-6">
          {hasCalculation ? (
            <>
              {/* Materials */}
              <div className="bg-white rounded-xl shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center">
                  <h2 className="text-lg font-semibold text-gray-900">Materiales e Insumos</h2>
                  <div className="flex space-x-2">
                    <button onClick={() => { setShowCreateProduct(true); setShowAddItem(false); }}
                      className="text-sm text-gray-500 border border-gray-200 rounded-lg px-3 py-1 hover:bg-gray-50 flex items-center space-x-1">
                      <Plus size={14} /> <span>Crear producto</span>
                    </button>
                    <button onClick={() => { setShowAddItem(true); setShowCreateProduct(false); }}
                      className="text-sm text-amber-600 border border-amber-200 rounded-lg px-3 py-1 hover:bg-amber-50 flex items-center space-x-1">
                      <Plus size={14} /> <span>Agregar ítem</span>
                    </button>
                  </div>
                </div>

                {/* Add item inline */}
                {showAddItem && (
                  <div className="px-6 py-4 bg-amber-50 border-b space-y-3">
                    <p className="text-sm font-medium text-amber-800">Agregar material / insumo</p>
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input type="text" placeholder="Buscar en catálogo..." value={newItemSearch}
                        onChange={e => { setNewItemSearch(e.target.value); setNewItem(ni => ({ ...ni, product_name: e.target.value, product_id: "" })); }}
                        className="w-full pl-8 pr-3 py-2 border rounded-lg text-sm" />
                      {newItemSearch && filteredProducts.length > 0 && !newItem.product_id && (
                        <div className="absolute z-20 w-full bg-white border rounded-lg shadow-lg mt-1 max-h-44 overflow-y-auto">
                          {filteredProducts.map(p => (
                            <button key={p.id} type="button"
                              onClick={() => { setNewItem({ product_id: p.id, product_name: p.name, unit: p.unit, unit_cost: p.current_price, adjusted_qty: newItem.adjusted_qty }); setNewItemSearch(p.name); }}
                              className="w-full text-left px-3 py-2 hover:bg-amber-50 text-sm flex justify-between">
                              <span>{p.name}</span>
                              <span className="text-gray-400 text-xs">${(p.current_price || 0).toLocaleString("es-AR")}/{p.unit}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs text-gray-500 mb-1 block">Cantidad</label>
                        <input type="number" step="0.01" value={newItem.adjusted_qty}
                          onChange={e => setNewItem(ni => ({ ...ni, adjusted_qty: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-3 py-2 border rounded-lg text-sm" />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500 mb-1 block">Unidad</label>
                        <select value={newItem.unit}
                          onChange={e => setNewItem(ni => ({ ...ni, unit: e.target.value }))}
                          className="w-full px-3 py-2 border rounded-lg text-sm">
                          {["un", "m", "m2", "kg", "barra", "lt"].map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs text-gray-500 mb-1 block">Costo unit. ($)</label>
                        <input type="number" step="0.01" value={newItem.unit_cost}
                          onChange={e => setNewItem(ni => ({ ...ni, unit_cost: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-3 py-2 border rounded-lg text-sm" />
                      </div>
                    </div>
                    <div className="flex justify-end space-x-2">
                      <button onClick={() => { setShowAddItem(false); setNewItemSearch(""); }} className="px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-lg text-sm">Cancelar</button>
                      <button onClick={confirmAddItem} className="px-3 py-1.5 bg-amber-500 text-white rounded-lg text-sm hover:bg-amber-600">Agregar</button>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-gray-50 text-gray-600">
                      <tr>
                        <th className="px-6 py-3 font-medium">Descripción</th>
                        <th className="px-6 py-3 font-medium w-24">Cant.</th>
                        <th className="px-6 py-3 font-medium">Unidad</th>
                        <th className="px-6 py-3 font-medium">Costo Unit.</th>
                        <th className="px-6 py-3 font-medium">Subtotal</th>
                        <th className="px-6 py-3 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {items.length === 0 && (
                        <tr><td colSpan={6} className="px-6 py-6 text-center text-gray-400 text-sm">Sin materiales. Usá "Agregar ítem" para añadir.</td></tr>
                      )}
                      {items.map((item, idx) => (
                        <tr key={idx} className={item.is_override ? "bg-yellow-50" : ""}>
                          <td className="px-6 py-3 font-medium text-gray-900">{item.product_name}</td>
                          <td className="px-6 py-3">
                            <input type="number" step="0.01" value={item.adjusted_qty}
                              onChange={e => updateItem(idx, "adjusted_qty", parseFloat(e.target.value) || 0)}
                              className="w-full px-2 py-1 border rounded text-sm" />
                          </td>
                          <td className="px-6 py-3 text-gray-600">{item.unit}</td>
                          <td className="px-6 py-3 text-gray-600">${(item.unit_cost || 0).toLocaleString("es-AR")}</td>
                          <td className="px-6 py-3 font-medium text-gray-900">
                            ${((item.adjusted_qty || 0) * (item.unit_cost || 0)).toLocaleString("es-AR")}
                          </td>
                          <td className="px-6 py-3">
                            <button onClick={() => removeItem(idx)} className="text-gray-300 hover:text-red-500">
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Labor */}
              <div className="bg-white rounded-xl shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center">
                  <h2 className="text-lg font-semibold text-gray-900">Mano de Obra</h2>
                  <button onClick={() => setShowAddLabor(true)}
                    className="text-sm text-amber-600 border border-amber-200 rounded-lg px-3 py-1 hover:bg-amber-50 flex items-center space-x-1">
                    <Plus size={14} /> <span>Agregar rol</span>
                  </button>
                </div>

                {showAddLabor && (
                  <div className="px-6 py-4 bg-amber-50 border-b space-y-3">
                    <p className="text-sm font-medium text-amber-800">Agregar mano de obra</p>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs text-gray-500 mb-1 block">Rol / Descripción</label>
                        <input type="text" value={newLaborRow.role_name} placeholder="Ej: Oficial"
                          onChange={e => setNewLaborRow(nl => ({ ...nl, role_name: e.target.value }))}
                          list="labor-rates-list"
                          className="w-full px-3 py-2 border rounded-lg text-sm" />
                        <datalist id="labor-rates-list">
                          {laborRates.map(r => <option key={r.id} value={r.role_name} />)}
                        </datalist>
                      </div>
                      <div>
                        <label className="text-xs text-gray-500 mb-1 block">Horas</label>
                        <input type="number" step="0.5" value={newLaborRow.adjusted_hours}
                          onChange={e => setNewLaborRow(nl => ({ ...nl, adjusted_hours: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-3 py-2 border rounded-lg text-sm" />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500 mb-1 block">Tarifa/hr ($)</label>
                        <input type="number" step="100" value={newLaborRow.hourly_rate}
                          onChange={e => setNewLaborRow(nl => ({ ...nl, hourly_rate: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-3 py-2 border rounded-lg text-sm" />
                      </div>
                    </div>
                    <div className="flex justify-end space-x-2">
                      <button onClick={() => setShowAddLabor(false)} className="px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-lg text-sm">Cancelar</button>
                      <button onClick={confirmAddLabor} className="px-3 py-1.5 bg-amber-500 text-white rounded-lg text-sm hover:bg-amber-600">Agregar</button>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-gray-50 text-gray-600">
                      <tr>
                        <th className="px-6 py-3 font-medium">Rol</th>
                        <th className="px-6 py-3 font-medium w-24">Horas</th>
                        <th className="px-6 py-3 font-medium">Tarifa/hr</th>
                        <th className="px-6 py-3 font-medium">Subtotal</th>
                        <th className="px-6 py-3 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {labor.length === 0 && (
                        <tr><td colSpan={5} className="px-6 py-6 text-center text-gray-400 text-sm">Sin mano de obra.</td></tr>
                      )}
                      {labor.map((l, idx) => (
                        <tr key={idx}>
                          <td className="px-6 py-3 font-medium text-gray-900">{l.role_name}</td>
                          <td className="px-6 py-3">
                            <input type="number" step="0.5" value={l.adjusted_hours}
                              onChange={e => updateLabor(idx, "adjusted_hours", parseFloat(e.target.value) || 0)}
                              className="w-full px-2 py-1 border rounded text-sm" />
                          </td>
                          <td className="px-6 py-3 text-gray-600">
                            <input type="number" step="100" value={l.hourly_rate}
                              onChange={e => updateLabor(idx, "hourly_rate", parseFloat(e.target.value) || 0)}
                              className="w-20 px-2 py-1 border rounded text-sm" />
                          </td>
                          <td className="px-6 py-3 font-medium text-gray-900">
                            ${((l.adjusted_hours || 0) * (l.hourly_rate || 0)).toLocaleString("es-AR")}
                          </td>
                          <td className="px-6 py-3">
                            <button onClick={() => removeLabor(idx)} className="text-gray-300 hover:text-red-500">
                              <Trash2 size={16} />
                            </button>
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
                    <span>${summary.materialsCost.toLocaleString("es-AR")}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>Costo Mano de Obra:</span>
                    <span>${summary.laborCost.toLocaleString("es-AR")}</span>
                  </div>
                  <div className="flex justify-between items-center text-slate-300">
                    <span className="flex items-center space-x-2">
                      <span>Extras/Imprevistos</span>
                      <input type="number" value={summary.extras_pct}
                        onChange={e => { const ep = parseFloat(e.target.value) || 0; setSummary(recalcSummary(items, labor, ep, summary.margin_pct)); }}
                        className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-right" />
                      <span>%</span>
                    </span>
                    <span>${summary.extrasCost.toLocaleString("es-AR")}</span>
                  </div>
                  <div className="flex justify-between items-center text-slate-300">
                    <span className="flex items-center space-x-2">
                      <span>Margen Ganancia</span>
                      <input type="number" value={summary.margin_pct}
                        onChange={e => { const mp = parseFloat(e.target.value) || 0; setSummary(recalcSummary(items, labor, summary.extras_pct, mp)); }}
                        className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-right" />
                      <span>%</span>
                    </span>
                    <span>${summary.marginCost.toLocaleString("es-AR")}</span>
                  </div>
                  <div className="col-span-2 border-t border-slate-700 pt-4 mt-2 flex justify-between items-center text-lg font-bold">
                    <span>Precio Final Sugerido:</span>
                    <span className="text-emerald-400">${summary.finalPrice.toLocaleString("es-AR")}</span>
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Notas para el cliente (PDF)</label>
                  <textarea value={formData.notes}
                    onChange={e => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" rows={3} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Notas internas (privadas)</label>
                  <textarea value={formData.internal_notes}
                    onChange={e => setFormData({ ...formData, internal_notes: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500 bg-yellow-50" rows={2} />
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white rounded-xl shadow-sm p-12 flex flex-col items-center justify-center text-gray-400 border-2 border-dashed border-gray-200">
              <Calculator size={48} className="mb-4 text-gray-300" />
              <p className="text-lg font-medium text-gray-500">Listo para empezar</p>
              <p className="text-sm">Elegí una plantilla o "Ninguna" y presioná Calcular</p>
            </div>
          )}
        </div>
      </div>

      {/* ── Modal: PDF ── */}
      {showPdfModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md">
            <h2 className="text-xl font-bold mb-4">Opciones de PDF</h2>
            <div className="space-y-4">
              <label className="flex items-center space-x-2">
                <input type="checkbox" checked={pdfSettings.showBreakdown}
                  onChange={e => setPdfSettings({ ...pdfSettings, showBreakdown: e.target.checked })}
                  className="rounded text-amber-600" />
                <span>Mostrar desglose de materiales</span>
              </label>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Términos y Condiciones</label>
                <textarea value={pdfSettings.terms}
                  onChange={e => setPdfSettings({ ...pdfSettings, terms: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg" rows={4} />
              </div>
            </div>
            <div className="flex justify-end space-x-3 mt-6">
              <button onClick={() => setShowPdfModal(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
              <button onClick={generatePDF} className="px-4 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600">Descargar PDF</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Create product ── */}
      {showCreateProduct && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md">
            <h2 className="text-xl font-bold mb-4">Crear Producto</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                <input type="text" value={newProduct.name}
                  onChange={e => setNewProduct(p => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Unidad</label>
                  <select value={newProduct.unit}
                    onChange={e => setNewProduct(p => ({ ...p, unit: e.target.value }))}
                    className="w-full px-3 py-2 border rounded-lg">
                    {["un", "m", "m2", "kg", "barra", "lt"].map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Precio ($)</label>
                  <input type="number" step="0.01" value={newProduct.current_price}
                    onChange={e => setNewProduct(p => ({ ...p, current_price: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 border rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Categoría</label>
                <input type="text" value={newProduct.category}
                  onChange={e => setNewProduct(p => ({ ...p, category: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end space-x-3 mt-6">
              <button onClick={() => setShowCreateProduct(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
              <button onClick={handleCreateProduct} className="px-4 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600">Crear y agregar</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Create client ── */}
      {showCreateClient && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md">
            <h2 className="text-xl font-bold mb-4">Crear Cliente</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                <input type="text" value={newClient.name}
                  onChange={e => setNewClient(c => ({ ...c, name: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Contacto</label>
                <input type="text" value={newClient.contact}
                  onChange={e => setNewClient(c => ({ ...c, contact: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">CUIT</label>
                <input type="text" value={newClient.cuit}
                  onChange={e => setNewClient(c => ({ ...c, cuit: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Dirección</label>
                <input type="text" value={newClient.address}
                  onChange={e => setNewClient(c => ({ ...c, address: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end space-x-3 mt-6">
              <button onClick={() => setShowCreateClient(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
              <button onClick={handleCreateClient} className="px-4 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600">Crear cliente</button>
            </div>
          </div>
        </div>
      )}

      {/* click outside dropdown */}
      {showClientDropdown && (
        <div className="fixed inset-0 z-10" onClick={() => setShowClientDropdown(false)} />
      )}
    </div>
  );
}
