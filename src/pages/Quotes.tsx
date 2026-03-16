import { useEffect, useState } from "react";
import { useAuthStore } from "../store/authStore";
import { Link } from "react-router-dom";
import { Plus, Edit2 } from "lucide-react";
import { quotesApi } from "../lib/api";

export default function Quotes() {
  const { user } = useAuthStore();
  const [quotes, setQuotes] = useState<any[]>([]);

  const fetchQuotes = async () => {
    try {
      const data = await quotesApi.getAll();
      setQuotes(data);
    } catch (err) {
      console.error("Error cargando presupuestos:", err);
    }
  };

  useEffect(() => {
    fetchQuotes();
  }, []);

  const updateStatus = async (id: number, status: string) => {
    if (!user) return;
    try {
      await quotesApi.updateStatus(id, status, user.id);
      await fetchQuotes();
    } catch (err) {
      console.error("Error actualizando estado:", err);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center space-y-4 sm:space-y-0">
        <h1 className="text-2xl font-bold text-gray-900">Presupuestos</h1>
        <Link
          to="/quotes/new"
          className="w-full sm:w-auto bg-amber-500 text-white px-4 py-2 rounded-lg flex items-center justify-center space-x-2 hover:bg-amber-600 transition-colors"
        >
          <Plus size={20} />
          <span>Nuevo Presupuesto</span>
        </Link>
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="px-6 py-3 font-medium">Obra</th>
                <th className="px-6 py-3 font-medium">Cliente</th>
                <th className="px-6 py-3 font-medium">Fecha</th>
                <th className="px-6 py-3 font-medium">Estado</th>
                <th className="px-6 py-3 font-medium">Total</th>
                <th className="px-6 py-3 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {quotes.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-gray-500">
                    No hay presupuestos cargados
                  </td>
                </tr>
              )}
              {quotes.map((q) => (
                <tr key={q.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 font-medium text-gray-900">
                    {q.project_name}
                    {q.version > 1 && (
                      <span className="ml-2 text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">
                        v{q.version}
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-gray-600">{q.client_name}</td>
                  <td className="px-6 py-4 text-gray-600 whitespace-nowrap">
                    {new Date(q.created_at).toLocaleDateString("es-AR")}
                  </td>
                  <td className="px-6 py-4">
                    <select
                      value={q.status}
                      onChange={(e) => updateStatus(q.id, e.target.value)}
                      className={`text-xs font-medium rounded-full px-2 py-1 border-0 focus:ring-2 focus:ring-amber-500 cursor-pointer w-32
                        ${q.status === "aceptado" ? "bg-green-100 text-green-800" :
                          q.status === "rechazado" ? "bg-red-100 text-red-800" :
                            q.status === "enviado" ? "bg-blue-100 text-blue-800" :
                              q.status === "visto" ? "bg-purple-100 text-purple-800" :
                                q.status === "en producción" ? "bg-amber-100 text-amber-800" :
                                  q.status === "finalizado" ? "bg-teal-100 text-teal-800" :
                                    q.status === "expirado" ? "bg-gray-100 text-gray-800" :
                                      "bg-yellow-100 text-yellow-800"}`}
                    >
                      <option value="borrador">Borrador</option>
                      <option value="enviado">Enviado</option>
                      <option value="visto">Visto</option>
                      <option value="aceptado">Aceptado</option>
                      <option value="rechazado">Rechazado</option>
                      <option value="expirado">Expirado</option>
                      <option value="en producción">En Producción</option>
                      <option value="finalizado">Finalizado</option>
                    </select>
                  </td>
                  <td className="px-6 py-4 font-medium text-gray-900 whitespace-nowrap">
                    ${(q.final_price || 0).toLocaleString("es-AR")}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Link to={`/quotes/${q.id}`} className="text-amber-600 hover:text-amber-900">
                      <Edit2 size={18} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
