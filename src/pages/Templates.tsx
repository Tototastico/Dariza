import { useEffect, useState } from "react";
import { useAuthStore } from "../store/authStore";
import { FileSpreadsheet, Plus, Edit2 } from "lucide-react";

export default function Templates() {
  const { token, user } = useAuthStore();
  const [templates, setTemplates] = useState<any[]>([]);

  const fetchTemplates = () => {
    fetch("/api/templates", { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(setTemplates);
  };

  useEffect(() => {
    fetchTemplates();
  }, [token]);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">Plantillas de Trabajo</h1>
        {user?.role === 'admin' && (
          <button className="bg-amber-600 text-white px-4 py-2 rounded-lg flex items-center space-x-2 hover:bg-indigo-700">
            <Plus size={20} />
            <span>Nueva Plantilla</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {templates.map((t) => (
          <div key={t.id} className="bg-white rounded-xl shadow-sm p-6 border border-gray-100 hover:border-indigo-100 transition-colors">
            <div className="flex justify-between items-start mb-4">
              <div className="p-3 bg-indigo-50 text-indigo-600 rounded-lg">
                <FileSpreadsheet size={24} />
              </div>
              {user?.role === 'admin' && (
                <button className="text-gray-400 hover:text-indigo-600">
                  <Edit2 size={18} />
                </button>
              )}
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-1">{t.name}</h3>
            <p className="text-sm text-gray-500 mb-4 line-clamp-2">{t.description}</p>
            
            <div className="space-y-2">
              <div className="text-xs font-medium text-gray-500 uppercase tracking-wider">Inputs Requeridos</div>
              <div className="flex flex-wrap gap-2">
                {t.inputs_schema.map((input: any) => (
                  <span key={input.name} className="px-2 py-1 bg-gray-100 text-gray-600 rounded text-xs">
                    {input.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
