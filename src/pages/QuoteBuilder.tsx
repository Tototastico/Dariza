import { useEffect, useState, useCallback } from "react";
import { useAuthStore } from "../store/authStore";
import { useParams, useNavigate } from "react-router-dom";
import {
  Save, Plus, Calculator, FileText, Trash2, X, ChevronDown, ChevronUp, Search
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { clientsApi, templatesApi, quotesApi, calculateQuote, companySettingsApi } from "../lib/api";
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
    deposit_pct: 60,
  });

  // Client extra data (for PDF)
  const [clientPhone, setClientPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientCuit, setClientCuit] = useState("");

  // Company settings
  const [companySettings, setCompanySettings] = useState<any>({
    company_name: 'Herrería Dariza',
    phone: '1171486478',
    email: 'herreria.ariza@gmail.com',
    deposit_pct: 60,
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
  const [newItem, setNewItem] = useState({ product_id: "", product_name: "", description: "", unit: "un", unit_cost: 0, adjusted_qty: 1 });
  const [newLaborRow, setNewLaborRow] = useState({ role_name: "", hourly_rate: 0, adjusted_hours: 1 });
  const [newProduct, setNewProduct] = useState({ name: "", unit: "un", current_price: 0, category: "" });

  // client inline-create
  const [showCreateClient, setShowCreateClient] = useState(false);
  const [newClient, setNewClient] = useState({ name: "", contact: "", cuit: "", address: "", phone: "", email: "" });

  const [isCalculating, setIsCalculating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // pdf
  const [pdfSettings, setPdfSettings] = useState({
    showBreakdown: true,
    terms: "Precios SIN IVA (abonando en efectivo)\nPrecios sujetos a modificación por cambio de valor de materiales.\nValores expresados en pesos Argentinos (ARS)\nCondiciones de entrega: Se entrega con pintura antioxido negro o blanco (NO es pintura final)",
  });
  const [showPdfModal, setShowPdfModal] = useState(false);

  // ── load data ─────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      const [c, t, { data: lr }, { data: prods }, cs] = await Promise.all([
        clientsApi.getAll(),
        templatesApi.getAll(),
        supabase.from("labor_rates").select("*"),
        supabase.from("products").select("*").order("name"),
        companySettingsApi.get(),
      ]);
      setClients(c);
      setTemplates(t);
      setLaborRates(lr || []);
      setAllProducts(prods || []);
      if (cs) {
        setCompanySettings(cs);
        setFormData(f => ({ ...f, deposit_pct: cs.deposit_pct || 60 }));
      }

      if (id) {
        const quote = await quotesApi.getById(parseInt(id));
        setFormData({
          client_id: quote.client_id ? String(quote.client_id) : "",
          project_name: quote.project_name,
          project_address: quote.project_address || "",
          notes: quote.notes || "",
          internal_notes: quote.internal_notes || "",
          template_id: "none",
          deposit_pct: quote.deposit_pct || 60,
        });

        // Restore client extra data
        if (quote.client_phone) setClientPhone(quote.client_phone);
        if (quote.client_email) setClientEmail(quote.client_email);
        if (quote.client_cuit) setClientCuit(quote.client_cuit);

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
  const handleCalculate = async (tId?: string) => {
    const targetId = tId || formData.template_id;
    if (!targetId || targetId === "none") {
      setItems([]);
      setLabor([]);
      setSummary(recalcSummary([], [], 10, 30));
      setHasCalculation(true);
      return;
    }
    setIsCalculating(true);
    try {
      const template = await templatesApi.getById(parseInt(targetId));
      
      // Merge current inputs with defaults
      const finalInputs = { ...templateInputs };
      template.inputs_schema?.forEach((inp: any) => {
        if (finalInputs[inp.name] === undefined) finalInputs[inp.name] = inp.default ?? 0;
      });

      const templateWithRates = {
        ...template,
        labor: (template.labor || []).map((rule: any) => ({
          ...rule,
          hourly_rate: laborRates.find((r) => r.role_name === rule.role_name)?.rate_per_hour || 0,
        })),
      };
      
      const result = calculateQuote(templateWithRates, finalInputs, templateOptions);
      setItems(result.items);
      setLabor(result.labor);
      
      // Use template defaults for summary if new
      const extras = id ? summary.extras_pct : (template.settings?.extras ?? 10);
      const margin = id ? summary.margin_pct : (template.settings?.margin ?? 30);
      
      setSummary(recalcSummary(result.items, result.labor, extras, margin));
      setHasCalculation(true);
    } catch (e) {
      console.error(e);
      alert("Error al calcular");
    } finally {
      setIsCalculating(false);
    }
  };

  const handleTemplateChange = async (val: string) => {
    setFormData(f => ({ ...f, template_id: val }));
    if (val === "none") {
      setTemplateInputs({});
      setTemplateOptions({});
      return;
    }

    try {
      const template = await templatesApi.getById(parseInt(val));
      const defaults: any = {};
      template.inputs_schema?.forEach((inp: any) => {
        defaults[inp.name] = inp.default ?? 0;
      });
      setTemplateInputs(defaults);
      
      const opts: any = {};
      template.options_schema?.forEach((opt: any) => {
        opts[opt.name] = opt.default ?? false;
      });
      setTemplateOptions(opts);
    } catch (e) {
      console.error("Error fetching template", e);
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
      description: newItem.description || "",
      unit: newItem.unit,
      unit_cost: newItem.unit_cost,
      adjusted_qty: newItem.adjusted_qty,
      calculated_qty: newItem.adjusted_qty,
      is_override: false,
    }];
    setItems(next);
    updateSummary(next, labor);
    setNewItem({ product_id: "", product_name: "", description: "", unit: "un", unit_cost: 0, adjusted_qty: 1 });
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
    setNewItem({ product_id: data.id, product_name: data.name, description: "", unit: data.unit, unit_cost: data.current_price, adjusted_qty: 1 });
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
      setClientPhone(created.phone || "");
      setClientEmail(created.email || "");
      setClientCuit(created.cuit || "");
      setNewClient({ name: "", contact: "", cuit: "", address: "", phone: "", email: "" });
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
        deposit_pct: formData.deposit_pct,
        client_name_free: clientMode === "free" ? freeClientName : null,
        client_phone_free: clientMode === "free" ? clientPhone : null,
        client_email_free: clientMode === "free" ? clientEmail : null,
        client_cuit_free: clientMode === "free" ? clientCuit : null,
      };
      if (clientId) quoteData.client_id = parseInt(clientId);

      const clientExtra = clientId ? { phone: clientPhone, email: clientEmail, cuit: clientCuit } : null;

      const cleanItems = items.map(it => ({
        product_id: it.product_id || null,
        product_name_free: it.product_id ? null : (it.product_name || null),
        description: it.description || null,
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
        await quotesApi.update(parseInt(id), quoteData, cleanItems, cleanLabor, user.id, clientExtra);
      } else {
        await quotesApi.create(quoteData, cleanItems, cleanLabor, user.id, clientExtra);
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
    const pageW = doc.internal.pageSize.getWidth();
    const clientName = clientMode === "free"
      ? freeClientName
      : (clients.find(c => String(c.id) === formData.client_id)?.name || "");
    const quoteNumber = id || "—";

    // Helper for Argentine number formatting
    const fmtNum = (n: number) => n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // ═══ HEADER: "Presupuesto N°XX" ═══
    doc.setFillColor(230, 230, 230);
    doc.rect(0, 10, pageW, 14, "F");
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(0, 0, 0);
    doc.text(`Presupuesto N°${quoteNumber}`, pageW / 2, 19, { align: "center" });

    // ═══ COMPANY INFO (left) ═══
    const infoY = 30;
    // Logo placeholder (border box)
    doc.setDrawColor(0);
    doc.setLineWidth(0.5);
    doc.rect(14, infoY, 25, 25);
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.text("DARIZA", 26.5, infoY + 15, { align: "center" });

    // Company text
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text(companySettings.company_name || "Herrería Dariza", 42, infoY + 5);
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(`Teléfono: ${companySettings.phone || ""}`, 42, infoY + 11);
    doc.text(`Mail: ${companySettings.email || ""}`, 42, infoY + 17);

    // ═══ CLIENT INFO (right) ═══
    const clientX = 115;
    doc.setFillColor(220, 220, 220);
    doc.rect(clientX, infoY - 2, pageW - clientX - 10, 7, "F");
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.text("Datos del cliente", clientX + (pageW - clientX - 10) / 2, infoY + 3, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    const colL = clientX + 2;
    const colR = 160;
    let cy = infoY + 10;
    doc.setFont("helvetica", "bold");
    doc.text("Cliente:", colL, cy);
    doc.setFont("helvetica", "normal");
    doc.text(clientName, colL + 16, cy);
    doc.setFont("helvetica", "bold");
    doc.text("Telefono:", colR, cy);
    doc.setFont("helvetica", "normal");
    doc.text(clientPhone || "", colR + 19, cy);

    cy += 5;
    doc.setFont("helvetica", "bold");
    doc.text("Obra:", colL, cy);
    doc.setFont("helvetica", "normal");
    doc.text(formData.project_name, colL + 12, cy);
    doc.setFont("helvetica", "bold");
    doc.text("Mail:", colR, cy);
    doc.setFont("helvetica", "normal");
    doc.text(clientEmail || "", colR + 10, cy);

    cy += 5;
    doc.setFont("helvetica", "bold");
    doc.text("Cuit:", colL, cy);
    doc.setFont("helvetica", "normal");
    doc.text(clientCuit || "", colL + 10, cy);

    // ═══ DATE ROW ═══
    const dateY = infoY + 28;
    doc.setDrawColor(0);
    doc.setLineWidth(0.3);
    doc.line(14, dateY, pageW - 14, dateY);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text("Fecha:", 16, dateY + 5);
    doc.setFont("helvetica", "normal");
    doc.text(new Date().toLocaleDateString("es-AR"), 32, dateY + 5);
    doc.setFont("helvetica", "italic");
    doc.text("Presupuesto válido por 48 hs.", pageW - 16, dateY + 5, { align: "right" });
    doc.line(14, dateY + 7, pageW - 14, dateY + 7);

    // ═══ ITEMS TABLE ═══
    let startY = dateY + 10;

    // Build table data
    const tableBody: any[][] = [];
    items.forEach((item) => {
      const desc = item.description || item.product_name || "";
      const qty = item.adjusted_qty || 0;
      const unitCost = item.unit_cost || 0;
      const total = qty * unitCost;
      tableBody.push([
        desc,
        qty.toString(),
        `$   ${fmtNum(unitCost)}`,
        `$   ${fmtNum(total)}`,
      ]);
    });

    // Add empty rows to fill at least 4 rows
    while (tableBody.length < 4) {
      tableBody.push(["", "", "$   -", "$   -"]);
    }

    autoTable(doc, {
      startY,
      head: [["Descripcion", "Unidades", "Precio unit.", "Total"]],
      body: tableBody,
      theme: "grid",
      headStyles: {
        fillColor: [200, 200, 200],
        textColor: [0, 0, 0],
        fontStyle: "bold",
        fontSize: 9,
        halign: "center",
      },
      columnStyles: {
        0: { cellWidth: 85, fontSize: 8 },
        1: { cellWidth: 25, halign: "center", fontSize: 8 },
        2: { cellWidth: 35, halign: "right", fontSize: 8 },
        3: { cellWidth: 35, halign: "right", fontSize: 8 },
      },
      styles: {
        fontSize: 8,
        cellPadding: 3,
        lineColor: [0, 0, 0],
        lineWidth: 0.3,
      },
      margin: { left: 14, right: 16 },
    });

    startY = (doc as any).lastAutoTable.finalY + 5;

    // ═══ TOTALS SECTION ═══
    const totalSinIva = summary.finalPrice || 0;
    const depositPct = formData.deposit_pct || 60;
    const remainPct = 100 - depositPct;
    const depositAmt = totalSinIva * (depositPct / 100);
    const remainAmt = totalSinIva * (remainPct / 100);

    const totalsX = 95;
    const amtX = pageW - 16;

    // Total line
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text("Total presupuestado SIN IVA:", totalsX, startY, { align: "right" });
    doc.text("$", totalsX + 5, startY);
    doc.setFontSize(13);
    doc.text(fmtNum(totalSinIva), amtX, startY, { align: "right" });

    startY += 7;
    doc.setFontSize(8);
    doc.setFont("helvetica", "italic");
    doc.text(`Se requiere para iniciar ( ${depositPct}% del total):`, totalsX, startY, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.text("$", totalsX + 5, startY);
    doc.text(fmtNum(depositAmt), amtX, startY, { align: "right" });

    startY += 6;
    doc.setFont("helvetica", "italic");
    doc.text(`Monto a abonar a final del trabajo(${remainPct}% del total ):`, totalsX, startY, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.text("$", totalsX + 5, startY);
    doc.text(fmtNum(remainAmt), amtX, startY, { align: "right" });

    // ═══ FOOTER NOTES ═══
    if (pdfSettings.terms) {
      startY += 12;
      doc.setDrawColor(0);
      doc.setLineWidth(0.3);
      doc.line(14, startY - 3, pageW - 14, startY - 3);

      const lines = pdfSettings.terms.split("\n");
      doc.setFontSize(7);
      doc.setFont("helvetica", "bold");
      doc.text(lines[0] || "", pageW / 2, startY + 2, { align: "center" });
      doc.setFont("helvetica", "italic");
      for (let i = 1; i < lines.length; i++) {
        doc.text(lines[i], pageW / 2, startY + 2 + (i * 4), { align: "center" });
      }
    }

    doc.save(`Presupuesto_N${quoteNumber}_${formData.project_name}.pdf`);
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
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center space-y-4 sm:space-y-0 px-1 sm:px-0">
        <h1 className="text-2xl font-bold text-gray-900">
          {id ? "Editar Presupuesto" : "Nuevo Presupuesto"}
        </h1>
        <div className="flex flex-col sm:flex-row w-full sm:w-auto space-y-2 sm:space-y-0 sm:space-x-3">
          {hasCalculation && (
            <button onClick={() => setShowPdfModal(true)}
              className="w-full sm:w-auto bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded-lg flex items-center justify-center space-x-2 hover:bg-gray-50">
              <FileText size={20} />
              <span>Generar PDF</span>
            </button>
          )}
          <button onClick={handleSave} disabled={isSaving}
            className="w-full sm:w-auto bg-amber-500 text-white px-4 py-2 rounded-lg flex items-center justify-center space-x-2 hover:bg-amber-600 disabled:opacity-50">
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
                          onClick={() => {
                    setFormData(f => ({ ...f, client_id: String(c.id) }));
                    setClientSearch(c.name);
                    setClientPhone(c.phone || "");
                    setClientEmail(c.email || "");
                    setClientCuit(c.cuit || "");
                    setShowClientDropdown(false);
                  }}>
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

            {/* Client phone / email / cuit — shown when client is selected */}
            {(formData.client_id || clientMode === "free") && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Teléfono cliente</label>
                  <input type="text" value={clientPhone}
                    onChange={e => setClientPhone(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
                    placeholder="Ej: 1171486478" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email cliente</label>
                  <input type="email" value={clientEmail}
                    onChange={e => setClientEmail(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
                    placeholder="cliente@email.com" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">CUIT cliente</label>
                  <input type="text" value={clientCuit}
                    onChange={e => setClientCuit(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
                    placeholder="20-12345678-9" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">% Seña para iniciar</label>
                  <input type="number" value={formData.deposit_pct}
                    onChange={e => setFormData({ ...formData, deposit_pct: parseFloat(e.target.value) || 60 })}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500"
                    min={0} max={100} />
                </div>
              </div>
            )}
          </div>

          {/* Template / Calculation */}
          <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
            <h2 className="text-lg font-semibold border-b pb-2">Cálculo</h2>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Plantilla Base</label>
              <select value={formData.template_id}
                onChange={e => handleTemplateChange(e.target.value)}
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

            <button onClick={() => handleCalculate()} disabled={isCalculating}
              className="w-full bg-slate-900 text-white py-2 rounded-lg flex items-center justify-center space-x-2 hover:bg-slate-800 disabled:opacity-50 transition-all">
              <Calculator size={18} />
              <span>{isCalculating ? "Cargando..." : formData.template_id === "none" ? "Iniciar presupuesto vacío" : "Cargar Materiales de Plantilla"}</span>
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
                  <div className="px-4 sm:px-6 py-4 bg-amber-50 border-b space-y-3">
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
                              onClick={() => { setNewItem({ product_id: p.id, product_name: p.name, description: newItem.description, unit: p.unit, unit_cost: p.current_price, adjusted_qty: newItem.adjusted_qty }); setNewItemSearch(p.name); }}
                              className="w-full text-left px-3 py-2 hover:bg-amber-50 text-sm flex justify-between">
                              <span>{p.name}</span>
                              <span className="text-gray-400 text-xs">${(p.current_price || 0).toLocaleString("es-AR")}/{p.unit}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">Descripción (para PDF)</label>
                      <textarea value={newItem.description}
                        onChange={e => setNewItem(ni => ({ ...ni, description: e.target.value }))}
                        className="w-full px-3 py-2 border rounded-lg text-sm" rows={2}
                        placeholder="Ej: Frente de parrilla realizada en chapa n 18..." />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-2">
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
                        <th className="px-6 py-3 font-medium">Descripción PDF</th>
                        <th className="px-6 py-3 font-medium w-24">Cant.</th>
                        <th className="px-6 py-3 font-medium">Unidad</th>
                        <th className="px-6 py-3 font-medium">Costo Unit.</th>
                        <th className="px-6 py-3 font-medium">Subtotal</th>
                        <th className="px-6 py-3 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {items.length === 0 && (
                        <tr><td colSpan={7} className="px-6 py-6 text-center text-gray-400 text-sm">Sin materiales. Usá "Agregar ítem" para añadir.</td></tr>
                      )}
                      {items.map((item, idx) => (
                        <tr key={idx} className={item.is_override ? "bg-yellow-50" : ""}>
                          <td className="px-6 py-3 font-medium text-gray-900">{item.product_name}</td>
                          <td className="px-6 py-3">
                            <input type="text" value={item.description || ""}
                              onChange={e => updateItem(idx, "description", e.target.value)}
                              className="w-full px-2 py-1 border rounded text-sm"
                              placeholder="Texto para el PDF" />
                          </td>
                          <td className="px-6 py-3">
                            <input type="number" step="0.01" value={item.adjusted_qty}
                              onChange={e => updateItem(idx, "adjusted_qty", parseFloat(e.target.value) || 0)}
                              className="w-full px-2 py-1 border rounded text-sm" />
                          </td>
                          <td className="px-6 py-3 text-gray-600">{item.unit}</td>
                          <td className="px-6 py-3 text-gray-600">
                            <div className="flex items-center">
                              <span className="mr-1">$</span>
                              <input type="number" step="0.01" value={item.unit_cost}
                                onChange={e => updateItem(idx, "unit_cost", parseFloat(e.target.value) || 0)}
                                className="w-24 px-2 py-1 border rounded text-sm" />
                            </div>
                          </td>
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
              <div className="bg-slate-900 text-white rounded-xl shadow-sm p-4 sm:p-6">
                <h2 className="text-lg font-semibold mb-4 border-b border-slate-700 pb-2">Resumen y Cierre</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-sm">
                  <div className="flex justify-between text-slate-300">
                    <span>Costo Materiales:</span>
                    <span className="font-mono">${summary.materialsCost.toLocaleString("es-AR")}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>Costo Mano de Obra:</span>
                    <span className="font-mono">${summary.laborCost.toLocaleString("es-AR")}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="flex items-center space-x-1">
                      <span>Extras</span>
                      <input type="number" value={summary.extras_pct}
                        onChange={e => { const ep = parseFloat(e.target.value) || 0; setSummary(recalcSummary(items, labor, ep, summary.margin_pct)); }}
                        className="w-12 px-1 py-1 bg-slate-800 border border-slate-700 rounded text-right text-xs" />
                      <span>%</span>
                    </span>
                    <span className="font-mono">${summary.extrasCost.toLocaleString("es-AR")}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="flex items-center space-x-1">
                      <span>Margen</span>
                      <input type="number" value={summary.margin_pct}
                        onChange={e => { const mp = parseFloat(e.target.value) || 0; setSummary(recalcSummary(items, labor, summary.extras_pct, mp)); }}
                        className="w-12 px-1 py-1 bg-slate-800 border border-slate-700 rounded text-right text-xs" />
                      <span>%</span>
                    </span>
                    <span className="font-mono">${summary.marginCost.toLocaleString("es-AR")}</span>
                  </div>
                  <div className="sm:col-span-2 border-t border-slate-700 pt-4 mt-2 flex justify-between items-center text-lg font-bold">
                    <span>Precio Final:</span>
                    <span className="text-emerald-400 font-mono">${summary.finalPrice.toLocaleString("es-AR")}</span>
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
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl p-4 sm:p-6 w-full max-w-md my-8">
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
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" rows={4} />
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
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl p-4 sm:p-6 w-full max-w-md my-8">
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
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500">
                    {["un", "m", "m2", "kg", "barra", "lt"].map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Precio ($)</label>
                  <input type="number" step="0.01" value={newProduct.current_price}
                    onChange={e => setNewProduct(p => ({ ...p, current_price: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Categoría</label>
                <input type="text" value={newProduct.category}
                  onChange={e => setNewProduct(p => ({ ...p, category: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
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
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl p-4 sm:p-6 w-full max-w-md my-8">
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
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Teléfono</label>
                  <input type="text" value={newClient.phone}
                    onChange={e => setNewClient(c => ({ ...c, phone: e.target.value }))}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input type="email" value={newClient.email}
                    onChange={e => setNewClient(c => ({ ...c, email: e.target.value }))}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">CUIT</label>
                <input type="text" value={newClient.cuit}
                  onChange={e => setNewClient(c => ({ ...c, cuit: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Dirección</label>
                <input type="text" value={newClient.address}
                  onChange={e => setNewClient(c => ({ ...c, address: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-amber-500" />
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
