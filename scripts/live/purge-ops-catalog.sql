-- Operational purge for workspace eltemna-group.
-- Keeps warehouses, categories, employees/HR, AI.

SELECT json_build_object(
  'products', (SELECT count(*) FROM public.erp_products WHERE workspace_id = 'eltemna-group'),
  'parties', (SELECT count(*) FROM public.erp_parties WHERE workspace_id = 'eltemna-group'),
  'invoices', (SELECT count(*) FROM public.erp_invoices WHERE workspace_id = 'eltemna-group'),
  'pos_invoices', (SELECT count(*) FROM public.erp_invoices WHERE workspace_id = 'eltemna-group' AND channel = 'pos'),
  'purchases', (SELECT count(*) FROM public.erp_purchase_invoices WHERE workspace_id = 'eltemna-group'),
  'lots', (SELECT count(*) FROM public.erp_stock_lots WHERE workspace_id = 'eltemna-group'),
  'movements', (SELECT count(*) FROM public.erp_stock_movements WHERE workspace_id = 'eltemna-group'),
  'warehouses', (SELECT count(*) FROM public.erp_warehouses WHERE workspace_id = 'eltemna-group'),
  'categories', (SELECT count(*) FROM public.erp_categories WHERE workspace_id = 'eltemna-group'),
  'employees', (SELECT count(*) FROM public.erp_employees WHERE workspace_id = 'eltemna-group'),
  'attendance', (SELECT count(*) FROM public.erp_attendance WHERE workspace_id = 'eltemna-group'),
  'ai', (SELECT count(*) FROM public.erp_ai_learning WHERE workspace_id = 'eltemna-group')
) AS before_counts;
