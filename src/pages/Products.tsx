import React, { useEffect, useState } from "react";
import { useAuthStore } from "../store/authStore";
import { Plus, Edit2, Upload } from "lucide-react";
import Papa from "papaparse";
import { productsApi } from "../lib/api";

const EMPTY_FORM = { name: "", sku: "", unit: "un", category: "", specification: "", standard_length: 0, weight_per_meter: 0, extra_cut_cost: 0, current_price: 0 };

export default function Products() {
  const { user } = useAuthStore();
  const [products, setProducts] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState<any>({ ...EMPTY_FORM });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchProducts = async () => {
    try {
      const data = await productsApi.getAll();
      setProducts(data);
    } catch (err) {
      console.error("Error cargando productos:", err);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: formData.name,
        sku: formData.sku || null,
        unit: formData.unit,
        category: formData.category || null,
        specification: formData.specification || null,
        standard_length: parseFloat(formData.standard_length) || null,
        weight_per_meter: parseFloat(formData.weight_per_meter) || null,
        extra_cut_cost: parseFloat(formData.extra_cut_cost) || 0,
        current_price: parseFloat(formData.current_price) || 0,
      };

      if (editingId) {
        await productsApi.update(editingId, payload);
      } else {
        await productsApi.create(payload);
      }
      setShowModal(false);
      setFormData({ ...EMPTY_FORM });
      setEditingId(null);
      await fetchProducts();
    } catch (err) {
      console.error("Error guardando producto:", err);
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (product: any) => {
    setFormData({ ...product });
    setEditingId(product.id);
    setShowModal(true);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      complete: async (results) => {
        for (const row of results.data as any[]) {
          if (!row.name) continue;
          await productsApi.create({
            name: row.name,
            sku: row.sku || null,
            unit: row.unit || "un",
            category: row.category || null,
            specification: row.specification || null,
            standard_length: parseFloat(row.standard_length) || null,
            weight_per_meter: parseFloat(row.weight_per_meter) || null,
            extra_cut_cost: parseFloat(row.extra_cut_cost) || 0,
            current_price: parseFloat(row.current_price) || 0,
          });
        }
        await fetchProducts();
        alert("Importación completada");
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center space-y-4 sm:space-y-0">
        <h1 className="text-2xl font-bold text-gray-900">Catálogo de Productos</h1>
        {user?.role !== "tecnico" && (
          <div className="flex flex-col sm:flex-row w-full sm:w-auto space-y-2 sm:space-y-0 sm:space-x-3">
            <label className="bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded-lg flex items-center justify-center space-x-2 hover:bg-gray-50 cursor-pointer">
              <Upload size={20} />
              <span>Importar CSV</span>
              <input type="file" accept=".csv" className="hidden" onChange={handleImport} />
            </label>
            <button
              onClick={() => { setFormData({ ...EMPTY_FORM }); setEditingId(null); setShowModal(true); }}
              className="bg-amber-600 text-white px-4 py-2 rounded-lg flex items-center justify-center space-x-2 hover:bg-amber-700 transition-colors"
            >
              <Plus size={20} />
              <span>Nuevo Producto</span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="px-6 py-3 font-medium">Nombre</th>
              <th className="px-6 py-3 font-medium">Categoría</th>
              <th className="px-6 py-3 font-medium">Unidad</th>
              <th className="px-6 py-3 font-medium">Precio Actual</th>
              {user?.role !== "tecnico" && <th className="px-6 py-3 font-medium text-right">Acciones</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {products.length === 0 && (
              <tr><td colSpan={5} className="px-6 py-8 text-center text-gray-500">No hay productos cargados</td></tr>
            )}
            {products.map((p) => (
              <tr key={p.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 font-medium text-gray-900">{p.name}</td>
                <td className="px-6 py-4 text-gray-600">{p.category}</td>
                <td className="px-6 py-4 text-gray-600">{p.unit}</td>
                <td className="px-6 py-4 font-medium text-gray-900">${(p.current_price || 0).toLocaleString('es-AR')}</td>
                {user?.role !== "tecnico" && (
                  <td className="px-6 py-4 text-right">
                    <button onClick={() => openEdit(p)} className="text-indigo-600 hover:text-indigo-900">
                      <Edit2 size={18} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl p-4 sm:p-6 w-full max-w-2xl my-8">
            <h2 className="text-xl font-bold mb-4">{editingId ? "Editar Producto" : "Nuevo Producto"}</h2>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                <input required type="text" value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">SKU</label>
                <input type="text" value={formData.sku || ""}
                  onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Unidad</label>
                <select value={formData.unit} onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500">
                  <option value="un">Unidad</option>
                  <option value="m">Metro</option>
                  <option value="m2">Metro Cuadrado</option>
                  <option value="kg">Kilogramo</option>
                  <option value="barra">Barra</option>
                  <option value="lt">Litro</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Categoría</label>
                <input type="text" value={formData.category || ""}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Precio Actual ($)</label>
                <input type="number" step="0.01" value={formData.current_price || 0}
                  onChange={(e) => setFormData({ ...formData, current_price: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
              </div>
              <div className="sm:col-span-2 flex justify-end space-x-3 mt-6">
                <button type="button" onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
                <button type="submit" disabled={saving}
                  className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50">
                  {saving ? "Guardando..." : "Guardar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
