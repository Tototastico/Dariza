import { useEffect, useState } from "react";
import { useAuthStore } from "../store/authStore";
import { FileSpreadsheet, Plus, X, Trash2, Edit2, Search } from "lucide-react";
import { templatesApi } from "../lib/api";
import { supabase } from "../lib/supabase";

const EMPTY_TEMPLATE = {
  name: "",
  description: "",
  inputs_schema: [] as any[],
  options_schema: [] as any[],
  settings: { margin: 30, extras: 10 },
  items: [] as any[],
  labor: [] as any[],
};

const EMPTY_INPUT = { name: "", label: "", default: 0 };
const EMPTY_OPTION = { name: "", label: "", default: false };

export default function Templates() {
  const { user } = useAuthStore();
  const [templates, setTemplates] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<any>(structuredClone(EMPTY_TEMPLATE));
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Catalogue data for selectors
  const [products, setProducts] = useState<any[]>([]);
  const [laborRates, setLaborRates] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState("");

  const fetchTemplates = async () => {
    try {
      const data = await templatesApi.getAll();
      setTemplates(
        data.map((t: any) => ({
          ...t,
          inputs_schema: typeof t.inputs_schema === "string" ? JSON.parse(t.inputs_schema) : t.inputs_schema || [],
          options_schema: typeof t.options_schema === "string" ? JSON.parse(t.options_schema) : t.options_schema || [],
          settings: typeof t.settings === "string" ? JSON.parse(t.settings) : t.settings || { margin: 30, extras: 10 },
        }))
      );
    } catch (err) {
      console.error("Error cargando plantillas:", err);
    }
  };

  const fetchData = async () => {
    const [{ data: p }, { data: l }] = await Promise.all([
      supabase.from("products").select("*").order("name"),
      supabase.from("labor_rates").select("*").order("role_name"),
    ]);
    setProducts(p || []);
    setLaborRates(l || []);
  };

  useEffect(() => {
    fetchTemplates();
    fetchData();
  }, []);

  const handleEdit = async (id: number) => {
    try {
      const full = await templatesApi.getById(id);
      setForm({
        name: full.name,
        description: full.description || "",
        inputs_schema: full.inputs_schema || [],
        options_schema: full.options_schema || [],
        settings: full.settings || { margin: 30, extras: 10 },
        items: full.items.map((i: any) => ({
          product_id: i.product_id,
          product_name: i.product_name,
          formula: i.formula,
          waste_factor: i.waste_factor || 1,
          rounding_rule: i.rounding_rule || "none"
        })),
        labor: full.labor.map((l: any) => ({
          role_name: l.role_name,
          formula_hours: l.formula_hours
        })),
      });
      setEditingId(id);
      setShowModal(true);
    } catch (err) {
      alert("Error al cargar detalle");
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("¿Eliminar plantilla?")) return;
    try {
      await templatesApi.delete(id);
      await fetchTemplates();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleSave = async () => {
    if (!form.name) return alert("El nombre es obligatorio");
    setSaving(true);
    try {
      const templateData = {
        name: form.name,
        description: form.description || null,
        inputs_schema: form.inputs_schema,
        options_schema: form.options_schema,
        settings: form.settings,
      };

      const cleanItems = form.items.map((it: any) => ({
        product_id: it.product_id,
        formula: it.formula,
        waste_factor: it.waste_factor,
        rounding_rule: it.rounding_rule,
      }));

      const cleanLabor = form.labor.map((lb: any) => ({
        role_name: lb.role_name,
        formula_hours: lb.formula_hours,
      }));

      if (editingId) {
        await templatesApi.update(editingId, templateData, cleanItems, cleanLabor);
      } else {
        await templatesApi.create(templateData, cleanItems, cleanLabor);
      }

      setShowModal(false);
      setForm(structuredClone(EMPTY_TEMPLATE));
      setEditingId(null);
      await fetchTemplates();
    } catch (e: any) {
      alert("Error: " + e.message);
    } finally {
      setSaving(false);
    }
  };

  const addInput = () => setForm((f: any) => ({ ...f, inputs_schema: [...f.inputs_schema, { ...EMPTY_INPUT }] }));
  const removeInput = (i: number) => setForm((f: any) => ({ ...f, inputs_schema: f.inputs_schema.filter((_: any, idx: number) => idx !== i) }));
  
  const addOption = () => setForm((f: any) => ({ ...f, options_schema: [...f.options_schema, { ...EMPTY_OPTION }] }));
  const removeOption = (i: number) => setForm((f: any) => ({ ...f, options_schema: f.options_schema.filter((_: any, idx: number) => idx !== i) }));

  const addItem = (p: any) => {
    setForm((f: any) => ({
      ...f,
      items: [...f.items, { product_id: p.id, product_name: p.name, formula: "1", waste_factor: 1, rounding_rule: "none" }]
    }));
    setProductSearch("");
  };

  const addLabor = () => {
    setForm((f: any) => ({
      ...f,
      labor: [...f.labor, { role_name: laborRates[0]?.role_name || "", formula_hours: "1" }]
    }));
  };

  const filteredProducts = products.filter(p => p.name.toLowerCase().includes(productSearch.toLowerCase()));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center space-y-4 sm:space-y-0">
        <h1 className="text-2xl font-bold text-gray-900">Plantillas de Trabajo</h1>
        {user?.role === "admin" && (
          <button
            onClick={() => { setForm(structuredClone(EMPTY_TEMPLATE)); setEditingId(null); setShowModal(true); }}
            className="w-full sm:w-auto bg-amber-600 text-white px-4 py-2 rounded-lg flex items-center justify-center space-x-2 hover:bg-amber-700 transition-colors"
          >
            <Plus size={20} />
            <span>Nueva Plantilla</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
        {templates.length === 0 && (
          <div className="col-span-3 py-12 text-center text-gray-500">
            No hay plantillas cargadas
          </div>
        )}
        {templates.map((t) => (
          <div
            key={t.id}
            className="bg-white rounded-xl shadow-sm p-6 border border-gray-100 hover:border-amber-100 transition-all flex flex-col"
          >
            <div className="flex justify-between items-start mb-3">
              <div className="p-3 bg-amber-50 text-amber-600 rounded-lg">
                <FileSpreadsheet size={24} />
              </div>
              <div className="flex space-x-1">
                <button onClick={() => handleEdit(t.id)} className="p-2 text-gray-400 hover:text-amber-600 transition-colors">
                  <Edit2 size={16} />
                </button>
                <button onClick={() => handleDelete(t.id)} className="p-2 text-gray-400 hover:text-red-600 transition-colors">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-1">{t.name}</h3>
            <p className="text-sm text-gray-500 mb-4 line-clamp-2 flex-grow">{t.description}</p>

            <div className="mt-auto pt-4 border-t space-y-3">
              <div className="flex gap-3 text-xs text-gray-400">
                <span>Margen: {t.settings?.margin ?? 30}%</span>
                <span>Extras: {t.settings?.extras ?? 10}%</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl p-4 sm:p-6 w-full max-w-4xl my-8">
            <div className="flex justify-between items-center mb-6 border-b pb-4">
              <h2 className="text-xl font-bold">{editingId ? "Editar Plantilla" : "Nueva Plantilla"}</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-700">
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Basic Info */}
              <div className="space-y-4">
                <h3 className="font-semibold text-gray-900 border-l-4 border-amber-500 pl-2">Información General</h3>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                  <input type="text" value={form.name}
                    onChange={e => setForm((f: any) => ({ ...f, name: e.target.value }))}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                  <textarea value={form.description}
                    onChange={e => setForm((f: any) => ({ ...f, description: e.target.value }))}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" rows={2} />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Margen por defecto (%)</label>
                    <input type="number" value={form.settings.margin}
                      onChange={e => setForm((f: any) => ({ ...f, settings: { ...f.settings, margin: parseFloat(e.target.value) || 0 } }))}
                      className="w-full px-3 py-2 border rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Extras por defecto (%)</label>
                    <input type="number" value={form.settings.extras}
                      onChange={e => setForm((f: any) => ({ ...f, settings: { ...f.settings, extras: parseFloat(e.target.value) || 0 } }))}
                      className="w-full px-3 py-2 border rounded-lg" />
                  </div>
                </div>

                {/* Inputs (dimensions) */}
                <div className="pt-4">
                  <div className="flex justify-between items-center mb-2">
                    <label className="text-sm font-medium text-gray-700">Variables / Dimensiones (inputs)</label>
                    <button onClick={addInput} className="text-xs text-amber-600 hover:underline flex items-center space-x-1">
                      <Plus size={12} /> <span>Agregar variable</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {form.inputs_schema.map((inp: any, i: number) => (
                      <div key={i} className="flex gap-2 items-center bg-gray-50 p-2 rounded-lg group">
                        <input type="text" placeholder="ID (ej: ancho)" value={inp.name}
                          onChange={e => setForm((f: any) => ({ ...f, inputs_schema: f.inputs_schema.map((x: any, idx: number) => idx === i ? { ...x, name: e.target.value } : x) }))}
                          className="w-24 px-2 py-1 border rounded text-xs" />
                        <input type="text" placeholder="Etiqueta (Ancho (m))" value={inp.label}
                          onChange={e => setForm((f: any) => ({ ...f, inputs_schema: f.inputs_schema.map((x: any, idx: number) => idx === i ? { ...x, label: e.target.value } : x) }))}
                          className="flex-1 px-2 py-1 border rounded text-xs" />
                        <input type="number" placeholder="Def" value={inp.default}
                          onChange={e => setForm((f: any) => ({ ...f, inputs_schema: f.inputs_schema.map((x: any, idx: number) => idx === i ? { ...x, default: parseFloat(e.target.value) || 0 } : x) }))}
                          className="w-16 px-2 py-1 border rounded text-xs" />
                        <button onClick={() => removeInput(i)} className="text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"><X size={14} /></button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Items and Labor */}
              <div className="space-y-6">
                {/* Materiales */}
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center space-y-2 sm:space-y-0">
                    <h3 className="font-semibold text-gray-900 border-l-4 border-amber-500 pl-2">Materiales Predefinidos</h3>
                    <div className="relative w-full sm:w-auto">
                      <div className="flex items-center space-x-1 border rounded-lg px-2 bg-white w-full sm:w-64">
                        <Search size={14} className="text-gray-400" />
                        <input type="text" placeholder="Agregar producto..." value={productSearch}
                          onChange={e => setProductSearch(e.target.value)}
                          className="w-full py-1 text-xs outline-none" />
                      </div>
                      {productSearch && filteredProducts.length > 0 && (
                        <div className="absolute right-0 top-full mt-1 w-full sm:w-64 bg-white border rounded-lg shadow-xl z-20 max-h-48 overflow-y-auto">
                          {filteredProducts.map(p => (
                            <button key={p.id} onClick={() => addItem(p)} className="w-full text-left px-3 py-2 hover:bg-amber-50 text-xs flex justify-between">
                              <span>{p.name}</span>
                              <span className="text-gray-400 capitalize">{p.unit}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3">
                    {form.items.length === 0 && <p className="text-center py-4 text-gray-400 text-sm">Sin materiales. Buscá uno arriba para comenzar.</p>}
                    {form.items.map((it: any, i: number) => (
                      <div key={i} className="bg-gray-50 rounded-lg p-3 space-y-2 text-sm border border-transparent hover:border-amber-200 transition-colors">
                        <div className="flex justify-between font-medium">
                          <span className="truncate max-w-[200px]">{it.product_name}</span>
                          <button onClick={() => setForm((f: any) => ({ ...f, items: f.items.filter((_: any, idx: number) => idx !== i) }))} className="text-gray-400 hover:text-red-500">
                             <Trash2 size={14} />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[10px] text-gray-400 uppercase font-bold">Fórmula o Cantidad</label>
                            <input type="text" value={it.formula} placeholder="Ej: 4 o (ancho + alto) * 2"
                              onChange={e => setForm((f: any) => ({ ...f, items: f.items.map((x: any, idx: number) => idx === i ? { ...x, formula: e.target.value } : x) }))}
                              className="w-full px-2 py-1 border rounded text-xs font-mono" />
                          </div>
                          <div>
                            <label className="text-[10px] text-gray-400 uppercase font-bold">Desperdicio (x1.1 = 10%)</label>
                            <input type="number" value={it.waste_factor} step="0.05"
                              onChange={e => setForm((f: any) => ({ ...f, items: f.items.map((x: any, idx: number) => idx === i ? { ...x, waste_factor: parseFloat(e.target.value) || 1 } : x) }))}
                              className="w-full px-2 py-1 border rounded text-xs" />
                          </div>
                        </div>
                        <div className="flex items-center space-x-2">
                          <label className="text-[10px] text-gray-400 uppercase font-bold">Redondeo:</label>
                          <select value={it.rounding_rule}
                            onChange={e => setForm((f: any) => ({ ...f, items: f.items.map((x: any, idx: number) => idx === i ? { ...x, rounding_rule: e.target.value } : x) }))}
                            className="bg-transparent text-xs outline-none">
                            <option value="none">Sin redondeo</option>
                            <option value="ceil">Hacia arriba (ceil)</option>
                            <option value="round">Al más cercano (round)</option>
                            <option value="floor">Hacia abajo (floor)</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mano de Obra */}
                <div className="space-y-4 pt-4 border-t">
                  <div className="flex justify-between items-center">
                    <h3 className="font-semibold text-gray-900 border-l-4 border-amber-500 pl-2">Mano de Obra</h3>
                    <button onClick={addLabor} className="text-xs text-amber-600 hover:underline flex items-center space-x-1">
                      <Plus size={12} /> <span>Agregar labor</span>
                    </button>
                  </div>
                  <div className="space-y-3">
                    {form.labor.map((lb: any, i: number) => (
                      <div key={i} className="bg-gray-50 rounded-lg p-3 grid grid-cols-2 gap-3 items-end">
                        <div className="col-span-1">
                          <label className="text-[10px] text-gray-400 uppercase font-bold">Rol</label>
                          <select value={lb.role_name}
                            onChange={e => setForm((f: any) => ({ ...f, labor: f.labor.map((x: any, idx: number) => idx === i ? { ...x, role_name: e.target.value } : x) }))}
                            className="w-full px-2 py-1 border rounded text-xs">
                            {laborRates.map(r => <option key={r.id} value={r.role_name}>{r.role_name}</option>)}
                          </select>
                        </div>
                        <div className="col-span-1 flex items-end space-x-2">
                          <div className="flex-grow">
                             <label className="text-[10px] text-gray-400 uppercase font-bold">Fórmula de Horas</label>
                             <input type="text" value={lb.formula_hours}
                               onChange={e => setForm((f: any) => ({ ...f, labor: f.labor.map((x: any, idx: number) => idx === i ? { ...x, formula_hours: e.target.value } : x) }))}
                               className="w-full px-2 py-1 border rounded text-xs font-mono" />
                          </div>
                          <button onClick={() => setForm((f: any) => ({ ...f, labor: f.labor.filter((_: any, idx: number) => idx !== i) }))} className="text-gray-300 hover:text-red-500 mb-1">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end space-x-3 mt-8 pt-6 border-t font-semibold">
              <button onClick={() => setShowModal(false)} className="px-6 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
                Cancelar
              </button>
              <button onClick={handleSave} disabled={saving}
                className="px-8 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 shadow-md shadow-amber-200 transition-all">
                {saving ? "Guardando..." : editingId ? "Guardar Cambios" : "Crear Plantilla"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
