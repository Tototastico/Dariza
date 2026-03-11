import { useEffect, useState } from "react";
import { useAuthStore } from "../store/authStore";
import { FileSpreadsheet, Plus, X } from "lucide-react";
import { templatesApi } from "../lib/api";
import { supabase } from "../lib/supabase";

const EMPTY_TEMPLATE = {
  name: "",
  description: "",
  inputs_schema: [] as any[],
  options_schema: [] as any[],
  settings: { margin: 30, extras: 10 },
};

const EMPTY_INPUT = { name: "", label: "", default: 0 };
const EMPTY_OPTION = { name: "", label: "", default: false };

export default function Templates() {
  const { user } = useAuthStore();
  const [templates, setTemplates] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<any>(structuredClone(EMPTY_TEMPLATE));
  const [saving, setSaving] = useState(false);

  const fetchTemplates = async () => {
    try {
      const data = await templatesApi.getAll();
      setTemplates(
        data.map((t: any) => ({
          ...t,
          inputs_schema:
            typeof t.inputs_schema === "string"
              ? JSON.parse(t.inputs_schema)
              : t.inputs_schema || [],
          options_schema:
            typeof t.options_schema === "string"
              ? JSON.parse(t.options_schema)
              : t.options_schema || [],
          settings:
            typeof t.settings === "string"
              ? JSON.parse(t.settings)
              : t.settings || { margin: 30, extras: 10 },
        }))
      );
    } catch (err) {
      console.error("Error cargando plantillas:", err);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, []);

  const addInput = () =>
    setForm((f: any) => ({ ...f, inputs_schema: [...f.inputs_schema, { ...EMPTY_INPUT }] }));
  const removeInput = (i: number) =>
    setForm((f: any) => ({ ...f, inputs_schema: f.inputs_schema.filter((_: any, idx: number) => idx !== i) }));
  const updateInput = (i: number, field: string, val: any) =>
    setForm((f: any) => ({
      ...f,
      inputs_schema: f.inputs_schema.map((inp: any, idx: number) =>
        idx === i ? { ...inp, [field]: val } : inp
      ),
    }));

  const addOption = () =>
    setForm((f: any) => ({ ...f, options_schema: [...f.options_schema, { ...EMPTY_OPTION }] }));
  const removeOption = (i: number) =>
    setForm((f: any) => ({ ...f, options_schema: f.options_schema.filter((_: any, idx: number) => idx !== i) }));
  const updateOption = (i: number, field: string, val: any) =>
    setForm((f: any) => ({
      ...f,
      options_schema: f.options_schema.map((opt: any, idx: number) =>
        idx === i ? { ...opt, [field]: val } : opt
      ),
    }));

  const handleSave = async () => {
    if (!form.name) return alert("El nombre es obligatorio");
    setSaving(true);
    try {
      const { error } = await supabase.from("work_templates").insert({
        name: form.name,
        description: form.description || null,
        inputs_schema: form.inputs_schema,
        options_schema: form.options_schema,
        settings: form.settings,
        items_schema: [],
        labor_schema: [],
      });
      if (error) throw error;
      setShowModal(false);
      setForm(structuredClone(EMPTY_TEMPLATE));
      await fetchTemplates();
    } catch (e: any) {
      alert("Error: " + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">Plantillas de Trabajo</h1>
        {user?.role === "admin" && (
          <button
            onClick={() => { setForm(structuredClone(EMPTY_TEMPLATE)); setShowModal(true); }}
            className="bg-amber-600 text-white px-4 py-2 rounded-lg flex items-center space-x-2 hover:bg-amber-700 transition-colors"
          >
            <Plus size={20} />
            <span>Nueva Plantilla</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {templates.length === 0 && (
          <div className="col-span-3 py-12 text-center text-gray-500">
            No hay plantillas cargadas
          </div>
        )}
        {templates.map((t) => (
          <div
            key={t.id}
            className="bg-white rounded-xl shadow-sm p-6 border border-gray-100 hover:border-amber-100 transition-colors"
          >
            <div className="p-3 bg-amber-50 text-amber-600 rounded-lg w-fit mb-3">
              <FileSpreadsheet size={24} />
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-1">{t.name}</h3>
            <p className="text-sm text-gray-500 mb-4 line-clamp-2">{t.description}</p>

            {t.inputs_schema?.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Inputs
                </div>
                <div className="flex flex-wrap gap-2">
                  {t.inputs_schema.map((inp: any) => (
                    <span key={inp.name} className="px-2 py-1 bg-gray-100 text-gray-600 rounded text-xs">
                      {inp.label}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-3 flex gap-3 text-xs text-gray-400">
              <span>Margen: {t.settings?.margin ?? 30}%</span>
              <span>Extras: {t.settings?.extras ?? 10}%</span>
            </div>
          </div>
        ))}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold">Nueva Plantilla</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-700">
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5">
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
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="text-sm font-medium text-gray-700">Dimensiones / Inputs</label>
                  <button onClick={addInput} className="text-xs text-amber-600 hover:underline flex items-center space-x-1">
                    <Plus size={12} /> <span>Agregar</span>
                  </button>
                </div>
                {form.inputs_schema.length === 0 && (
                  <p className="text-xs text-gray-400">Sin inputs (se pueden agregar después)</p>
                )}
                {form.inputs_schema.map((inp: any, i: number) => (
                  <div key={i} className="flex gap-2 mb-2 items-center">
                    <input type="text" placeholder="Nombre interno (ej: ancho)" value={inp.name}
                      onChange={e => updateInput(i, "name", e.target.value)}
                      className="flex-1 px-2 py-1.5 border rounded text-sm" />
                    <input type="text" placeholder="Etiqueta (ej: Ancho (m))" value={inp.label}
                      onChange={e => updateInput(i, "label", e.target.value)}
                      className="flex-1 px-2 py-1.5 border rounded text-sm" />
                    <input type="number" placeholder="Default" value={inp.default}
                      onChange={e => updateInput(i, "default", parseFloat(e.target.value) || 0)}
                      className="w-20 px-2 py-1.5 border rounded text-sm" />
                    <button onClick={() => removeInput(i)} className="text-gray-300 hover:text-red-500"><X size={14} /></button>
                  </div>
                ))}
              </div>

              {/* Options */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="text-sm font-medium text-gray-700">Opciones (checkboxes)</label>
                  <button onClick={addOption} className="text-xs text-amber-600 hover:underline flex items-center space-x-1">
                    <Plus size={12} /> <span>Agregar</span>
                  </button>
                </div>
                {form.options_schema.length === 0 && (
                  <p className="text-xs text-gray-400">Sin opciones</p>
                )}
                {form.options_schema.map((opt: any, i: number) => (
                  <div key={i} className="flex gap-2 mb-2 items-center">
                    <input type="text" placeholder="Nombre interno" value={opt.name}
                      onChange={e => updateOption(i, "name", e.target.value)}
                      className="flex-1 px-2 py-1.5 border rounded text-sm" />
                    <input type="text" placeholder="Etiqueta" value={opt.label}
                      onChange={e => updateOption(i, "label", e.target.value)}
                      className="flex-1 px-2 py-1.5 border rounded text-sm" />
                    <button onClick={() => removeOption(i)} className="text-gray-300 hover:text-red-500"><X size={14} /></button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end space-x-3 mt-6">
              <button onClick={() => setShowModal(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
                Cancelar
              </button>
              <button onClick={handleSave} disabled={saving}
                className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50">
                {saving ? "Guardando..." : "Crear Plantilla"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
