import { supabase } from './supabase';
import * as math from 'mathjs';

// ============================================================
// AUTH API
// ============================================================
export const authApi = {
    async login(email: string, password: string) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw new Error(error.message);

        // Fetch profile (role + name)
        const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', data.user.id)
            .single();

        if (profileError) throw new Error(profileError.message);

        return {
            session: data.session,
            user: {
                id: data.user.id,
                email: data.user.email!,
                name: profile.name,
                role: profile.role,
            },
        };
    },

    async logout() {
        const { error } = await supabase.auth.signOut();
        if (error) throw new Error(error.message);
    },

    async getSession() {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) return null;

        const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', data.session.user.id)
            .single();

        if (!profile) return null;

        return {
            session: data.session,
            user: {
                id: data.session.user.id,
                email: data.session.user.email!,
                name: profile.name,
                role: profile.role,
            },
        };
    },
};

// ============================================================
// DASHBOARD API
// ============================================================
export const dashboardApi = {
    async getStats() {
        const { data: quotes, error } = await supabase
            .from('quotes')
            .select('status, final_price');

        if (error) throw new Error(error.message);

        const stats = {
            total_quotes: quotes.length,
            accepted_quotes: quotes.filter((q) => q.status === 'aceptado').length,
            rejected_quotes: quotes.filter((q) => q.status === 'rechazado').length,
            sent_quotes: quotes.filter((q) => q.status === 'enviado').length,
            draft_quotes: quotes.filter((q) => q.status === 'borrador').length,
        };

        return stats;
    },

    async getRecentQuotes() {
        const { data, error } = await supabase
            .from('quotes')
            .select(`*, clients(name)`)
            .order('created_at', { ascending: false })
            .limit(5);

        if (error) throw new Error(error.message);

        return (data || []).map((q) => ({
            ...q,
            client_name: (q.clients as any)?.name ?? q.client_name_free ?? '',
        }));
    },
};

// ============================================================
// CLIENTS API
// ============================================================
export const clientsApi = {
    async getAll() {
        const { data, error } = await supabase
            .from('clients')
            .select('*')
            .order('name');
        if (error) throw new Error(error.message);
        return data || [];
    },

    async create(client: { name: string; contact?: string; cuit?: string; address?: string; notes?: string; phone?: string; email?: string }) {
        const { data, error } = await supabase
            .from('clients')
            .insert(client)
            .select()
            .single();
        if (error) throw new Error(error.message);
        return data;
    },

    async update(id: number, client: { name?: string; contact?: string; cuit?: string; address?: string; notes?: string; phone?: string; email?: string }) {
        const { data, error } = await supabase
            .from('clients')
            .update(client)
            .eq('id', id)
            .select()
            .single();
        if (error) throw new Error(error.message);
        return data;
    },
};

// ============================================================
// COMPANY SETTINGS API
// ============================================================
export const companySettingsApi = {
    async get() {
        const { data, error } = await supabase
            .from('company_settings')
            .select('*')
            .limit(1)
            .single();
        if (error) {
            // If no record exists, return defaults
            return { company_name: 'Herrería Dariza', phone: '1171486478', email: 'herreria.ariza@gmail.com', deposit_pct: 60 };
        }
        return data;
    },

    async update(settings: { company_name?: string; phone?: string; email?: string; deposit_pct?: number }) {
        // Get current id
        const { data: existing } = await supabase.from('company_settings').select('id').limit(1).single();
        if (existing) {
            const { data, error } = await supabase
                .from('company_settings')
                .update({ ...settings, updated_at: new Date().toISOString() })
                .eq('id', existing.id)
                .select()
                .single();
            if (error) throw new Error(error.message);
            return data;
        } else {
            const { data, error } = await supabase
                .from('company_settings')
                .insert(settings)
                .select()
                .single();
            if (error) throw new Error(error.message);
            return data;
        }
    },
};

// ============================================================
// PRODUCTS API
// ============================================================
export const productsApi = {
    async getAll() {
        const { data, error } = await supabase
            .from('products')
            .select('*')
            .order('name');
        if (error) throw new Error(error.message);
        return data || [];
    },

    async create(product: any) {
        const { data, error } = await supabase
            .from('products')
            .insert(product)
            .select()
            .single();
        if (error) throw new Error(error.message);
        return data;
    },

    async update(id: number, product: any) {
        const { data, error } = await supabase
            .from('products')
            .update(product)
            .eq('id', id)
            .select()
            .single();
        if (error) throw new Error(error.message);
        return data;
    },
};

// ============================================================
// TEMPLATES API
// ============================================================
export const templatesApi = {
    async getAll() {
        const { data, error } = await supabase
            .from('work_templates')
            .select('*')
            .order('name');
        if (error) throw new Error(error.message);
        return data || [];
    },

    async getById(id: number) {
        const { data: template, error } = await supabase
            .from('work_templates')
            .select('*')
            .eq('id', id)
            .single();
        if (error) throw new Error(error.message);

        const { data: items } = await supabase
            .from('template_items')
            .select(`*, products(name, unit, current_price)`)
            .eq('template_id', id);

        const { data: labor } = await supabase
            .from('template_labor_rules')
            .select('*')
            .eq('template_id', id);

        return {
            ...template,
            items: (items || []).map((item) => ({
                ...item,
                product_name: (item.products as any)?.name,
                unit: (item.products as any)?.unit,
                current_price: (item.products as any)?.current_price,
            })),
            labor: labor || [],
        };
    },

    async create(templateData: any, items: any[], labor: any[]) {
        const { data: template, error } = await supabase
            .from('work_templates')
            .insert(templateData)
            .select()
            .single();
        if (error) throw new Error(error.message);

        if (items.length > 0) {
            const { error: itemsError } = await supabase
                .from('template_items')
                .insert(items.map(i => ({ ...i, template_id: template.id })));
            if (itemsError) throw new Error(itemsError.message);
        }

        if (labor.length > 0) {
            const { error: laborError } = await supabase
                .from('template_labor_rules')
                .insert(labor.map(l => ({ ...l, template_id: template.id })));
            if (laborError) throw new Error(laborError.message);
        }

        return template;
    },

    async update(id: number, templateData: any, items: any[], labor: any[]) {
        const { error: updateError } = await supabase
            .from('work_templates')
            .update(templateData)
            .eq('id', id);
        if (updateError) throw new Error(updateError.message);

        // Replace items and labor
        await supabase.from('template_items').delete().eq('template_id', id);
        await supabase.from('template_labor_rules').delete().eq('template_id', id);

        if (items.length > 0) {
            const { error: itemsError } = await supabase
                .from('template_items')
                .insert(items.map(i => ({ ...i, template_id: id })));
            if (itemsError) throw new Error(itemsError.message);
        }

        if (labor.length > 0) {
            const { error: laborError } = await supabase
                .from('template_labor_rules')
                .insert(labor.map(l => ({ ...l, template_id: id })));
            if (laborError) throw new Error(laborError.message);
        }

        return { id };
    },

    async delete(id: number) {
        const { error } = await supabase.from('work_templates').delete().eq('id', id);
        if (error) throw new Error(error.message);
    }
};

// ============================================================
// CALCULATE QUOTE (client-side with mathjs)
// ============================================================
export function calculateQuote(template: any, inputs: Record<string, any>, options: Record<string, any>) {
    const scope = { ...inputs, ...options };

    const calculatedItems = (template.items || []).map((item: any) => {
        try {
            let qty = math.evaluate(item.formula, { ...scope });
            qty = qty * (item.waste_factor || 1);
            if (item.rounding_rule === 'ceil') qty = Math.ceil(qty);
            else if (item.rounding_rule === 'floor') qty = Math.floor(qty);
            else if (item.rounding_rule === 'round') qty = Math.round(qty);

            return {
                product_id: item.product_id,
                product_name: item.product_name,
                unit: item.unit,
                unit_cost: item.current_price,
                calculated_qty: qty,
                adjusted_qty: qty,
                total_cost: qty * item.current_price,
                is_override: false,
            };
        } catch (e) {
            console.error('Formula error', item.formula, e);
            return null;
        }
    }).filter(Boolean);

    const laborRules = template.labor || [];

    const fetchLaborRates = async () => {
        const { data } = await supabase.from('labor_rates').select('*');
        return data || [];
    };

    // This is sync — labor rates injected separately
    const calculatedLabor = laborRules.map((rule: any) => {
        try {
            const hours = math.evaluate(rule.formula_hours, { ...scope });
            return {
                role_name: rule.role_name,
                calculated_hours: hours,
                adjusted_hours: hours,
                hourly_rate: rule.hourly_rate || 0,
                total_cost: hours * (rule.hourly_rate || 0),
            };
        } catch (e) {
            console.error('Formula error', rule.formula_hours, e);
            return null;
        }
    }).filter(Boolean);

    const settings = template.settings || { margin: 30, extras: 10 };
    const materialsCost = calculatedItems.reduce((sum: number, item: any) => sum + item.total_cost, 0);
    const laborCost = calculatedLabor.reduce((sum: number, item: any) => sum + item.total_cost, 0);
    const extrasCost = (materialsCost + laborCost) * (settings.extras / 100);
    const totalCost = materialsCost + laborCost + extrasCost;
    const marginCost = totalCost * (settings.margin / 100);
    const finalPrice = totalCost + marginCost;

    return {
        items: calculatedItems,
        labor: calculatedLabor,
        summary: {
            materialsCost,
            laborCost,
            extrasCost,
            totalCost,
            marginCost,
            finalPrice,
            margin_pct: settings.margin,
            extras_pct: settings.extras,
        },
    };
}

// ============================================================
// QUOTES API
// ============================================================
export const quotesApi = {
    async getAll() {
        const { data, error } = await supabase
            .from('quotes')
            .select(`*, clients(name)`)
            .order('created_at', { ascending: false });
        if (error) throw new Error(error.message);
        return (data || []).map((q) => ({
            ...q,
            client_name: (q.clients as any)?.name ?? q.client_name_free ?? '',
        }));
    },

    async getById(id: number) {
        const { data: quote, error } = await supabase
            .from('quotes')
            .select(`*, clients(name, address, contact, cuit, phone, email)`)
            .eq('id', id)
            .single();
        if (error) throw new Error(error.message);

        const { data: items } = await supabase
            .from('quote_items')
            .select(`*, products(name, unit)`)
            .eq('quote_id', id);

        const { data: labor } = await supabase
            .from('quote_labor')
            .select('*')
            .eq('quote_id', id);

        return {
            ...quote,
            client_name: (quote.clients as any)?.name ?? quote.client_name_free ?? '',
            client_address: (quote.clients as any)?.address ?? '',
            client_contact: (quote.clients as any)?.contact ?? '',
            client_cuit: (quote.clients as any)?.cuit ?? quote.client_cuit_free ?? '',
            client_phone: (quote.clients as any)?.phone ?? quote.client_phone_free ?? '',
            client_email: (quote.clients as any)?.email ?? quote.client_email_free ?? '',
            items: (items || []).map((item) => ({
                ...item,
                product_name: item.product_name_free ?? (item.products as any)?.name ?? 'Item',
                unit: item.unit ?? (item.products as any)?.unit ?? 'un',
            })),
            labor: labor || [],
        };
    },

    async create(quoteData: any, items: any[], labor: any[], userId: string, clientExtra?: any) {
        if (quoteData.client_id && clientExtra) {
            await supabase.from('clients').update(clientExtra).eq('id', quoteData.client_id);
        }

        const { data: quote, error } = await supabase
            .from('quotes')
            .insert({ ...quoteData, user_id: userId })
            .select()
            .single();
        if (error) throw new Error(error.message);

        if (items.length > 0) {
            const { error: itemsError } = await supabase.from('quote_items').insert(
                items.map((item) => ({
                    quote_id: quote.id,
                    product_id: item.product_id || null,
                    product_name_free: item.product_id ? null : item.product_name_free ?? null,
                    description: item.description || null,
                    unit: item.unit ?? 'un',
                    calculated_qty: item.calculated_qty ?? item.adjusted_qty,
                    adjusted_qty: item.adjusted_qty,
                    unit_cost: item.unit_cost,
                    is_override: item.is_override || false,
                }))
            );
            if (itemsError) throw new Error(itemsError.message);
        }

        if (labor.length > 0) {
            const { error: laborError } = await supabase.from('quote_labor').insert(
                labor.map((l) => ({ ...l, quote_id: quote.id }))
            );
            if (laborError) throw new Error(laborError.message);
        }

        await supabase.from('quote_history').insert({
            quote_id: quote.id,
            user_id: userId,
            action: 'created',
            changes: { action: 'created' },
        });

        return quote;
    },

    async update(id: number, quoteData: any, items: any[], labor: any[], userId: string, clientExtra?: any) {
        if (quoteData.client_id && clientExtra) {
            await supabase.from('clients').update(clientExtra).eq('id', quoteData.client_id);
        }

        // Check if quote is locked
        const { data: current } = await supabase
            .from('quotes')
            .select('status, version')
            .eq('id', id)
            .single();

        const lockedStatuses = ['enviado', 'visto', 'aceptado', 'rechazado', 'expirado', 'en producción', 'finalizado'];
        const isLocked = current && lockedStatuses.includes(current.status);

        let targetId = id;

        if (isLocked) {
            // Create a new version
            const { data: newQuote, error } = await supabase
                .from('quotes')
                .insert({
                    ...quoteData,
                    user_id: userId,
                    version: (current!.version || 1) + 1,
                    parent_quote_id: id,
                    status: 'borrador',
                })
                .select()
                .single();
            if (error) throw new Error(error.message);
            targetId = newQuote.id;

            await supabase.from('quote_history').insert({
                quote_id: targetId,
                user_id: userId,
                action: 'new_version',
                changes: { from_id: id, from_version: current!.version },
            });
        } else {
            // Update existing
            const { error } = await supabase
                .from('quotes')
                .update({ ...quoteData, updated_at: new Date().toISOString() })
                .eq('id', id);
            if (error) throw new Error(error.message);

            // Delete old items and labor
            await supabase.from('quote_items').delete().eq('quote_id', id);
            await supabase.from('quote_labor').delete().eq('quote_id', id);

            await supabase.from('quote_history').insert({
                quote_id: id,
                user_id: userId,
                action: 'updated',
                changes: { action: 'updated' },
            });
        }

        // Insert new items and labor for targetId
        if (items.length > 0) {
            const { error: itemsError } = await supabase.from('quote_items').insert(
                items.map((item) => ({
                    quote_id: targetId,
                    product_id: item.product_id || null,
                    product_name_free: item.product_id ? null : item.product_name_free ?? null,
                    description: item.description || null,
                    unit: item.unit ?? 'un',
                    calculated_qty: item.calculated_qty ?? item.adjusted_qty,
                    adjusted_qty: item.adjusted_qty,
                    unit_cost: item.unit_cost,
                    is_override: item.is_override || false,
                }))
            );
            if (itemsError) throw new Error(itemsError.message);
        }
        if (labor.length > 0) {
            const { error: laborError } = await supabase.from('quote_labor').insert(
                labor.map((l) => ({
                    quote_id: targetId,
                    role_name: l.role_name,
                    calculated_hours: l.calculated_hours ?? l.adjusted_hours,
                    adjusted_hours: l.adjusted_hours,
                    hourly_rate: l.hourly_rate,
                }))
            );
            if (laborError) throw new Error(laborError.message);
        }

        return { id: targetId };
    },

    async updateStatus(id: number, status: string, userId: string) {
        const { error } = await supabase
            .from('quotes')
            .update({ status, updated_at: new Date().toISOString() })
            .eq('id', id);
        if (error) throw new Error(error.message);

        await supabase.from('quote_history').insert({
            quote_id: id,
            user_id: userId,
            action: 'status_change',
            changes: { status },
        });
    },
};
