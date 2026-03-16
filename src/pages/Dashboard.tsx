import { useEffect, useState } from "react";
import { FileText, CheckCircle, XCircle, Clock } from "lucide-react";
import { dashboardApi } from "../lib/api";

export default function Dashboard() {
  const [stats, setStats] = useState<any>(null);
  const [recentQuotes, setRecentQuotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [s, q] = await Promise.all([
          dashboardApi.getStats(),
          dashboardApi.getRecentQuotes(),
        ]);
        setStats(s);
        setRecentQuotes(q);
      } catch (err) {
        console.error("Error cargando dashboard:", err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) return <div className="text-gray-500">Cargando...</div>;
  if (!stats) return <div className="text-gray-500">Error cargando datos</div>;

  const statCards = [
    { label: "Total Presupuestos", value: stats.total_quotes || 0, icon: FileText, color: "bg-blue-500" },
    { label: "Aceptados", value: stats.accepted_quotes || 0, icon: CheckCircle, color: "bg-green-500" },
    { label: "Rechazados", value: stats.rejected_quotes || 0, icon: XCircle, color: "bg-red-500" },
    { label: "Borradores", value: stats.draft_quotes || 0, icon: Clock, color: "bg-yellow-500" },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
        {statCards.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <div key={i} className="bg-white rounded-xl shadow-sm p-4 md:p-6 flex items-center space-x-3 md:space-x-4">
              <div className={`p-2 md:p-3 rounded-lg text-white ${stat.color}`}>
                <Icon size={20} className="md:w-6 md:h-6" />
              </div>
              <div>
                <p className="text-xs md:text-sm font-medium text-gray-500">{stat.label}</p>
                <p className="text-xl md:text-2xl font-bold text-gray-900">{stat.value}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gray-900">Presupuestos Recientes</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="px-6 py-3 font-medium">Obra</th>
                <th className="px-6 py-3 font-medium">Cliente</th>
                <th className="px-6 py-3 font-medium">Estado</th>
                <th className="px-6 py-3 font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {recentQuotes.map((q: any) => (
                <tr key={q.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 font-medium text-gray-900">{q.project_name}</td>
                  <td className="px-6 py-4 text-gray-600">{q.client_name}</td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize
                      ${q.status === 'aceptado' ? 'bg-green-100 text-green-800' :
                        q.status === 'rechazado' ? 'bg-red-100 text-red-800' :
                          q.status === 'enviado' ? 'bg-blue-100 text-blue-800' :
                            q.status === 'visto' ? 'bg-purple-100 text-purple-800' :
                              q.status === 'en producción' ? 'bg-amber-100 text-amber-800' :
                                q.status === 'finalizado' ? 'bg-teal-100 text-teal-800' :
                                  q.status === 'expirado' ? 'bg-gray-100 text-gray-800' :
                                    'bg-yellow-100 text-yellow-800'}`}>
                      {q.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 font-medium text-gray-900">
                    ${(q.final_price || 0).toLocaleString('es-AR')}
                  </td>
                </tr>
              ))}
              {recentQuotes.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-gray-500">
                    No hay presupuestos recientes
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
