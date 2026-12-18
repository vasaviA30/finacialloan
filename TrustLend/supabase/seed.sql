-- TrustLend Synthetic Catalog Seed (Loan Products Only — No Hardcoded Passwords)
INSERT INTO public.loan_products (code, name, description, min_amount, max_amount, min_tenure_months, max_tenure_months, base_interest_rate, max_interest_rate, required_documents, optional_documents)
VALUES
  ('EDU', 'Education Loan', 'Tuition, hostel, and academic equipment financing for higher studies.', 25000, 2000000, 12, 84, 8.50, 10.50,
   '[{"category":"Identity Documents","label":"Synthetic Identity Reference"},{"category":"Supporting Documents","label":"Admission / Fee Structure Letter"},{"category":"Income Documents","label":"Co-Applicant Income Proof"}]'::jsonb,
   '[{"category":"Supporting Documents","label":"Prior Marksheet"}]'::jsonb),
  ('BUS', 'Business Loan', 'Working capital, inventory, and micro-enterprise equipment financing.', 50000, 5000000, 12, 60, 10.50, 14.50,
   '[{"category":"Identity Documents","label":"Synthetic Identity Reference"},{"category":"Income Documents","label":"Bank Statement Summary"},{"category":"Supporting Documents","label":"Business Registration Certificate"}]'::jsonb,
   '[{"category":"Supporting Documents","label":"GST / Invoice Summary"}]'::jsonb),
  ('PER', 'Personal Loan', 'Flexible unsecured credit for verified personal obligations.', 15000, 1500000, 6, 48, 11.00, 16.00,
   '[{"category":"Identity Documents","label":"Synthetic Identity Reference"},{"category":"Income Documents","label":"Recent Salary Slip / Income Proof"}]'::jsonb,
   '[{"category":"Employment Documents","label":"Employment Confirmation Letter"}]'::jsonb),
  ('HOM', 'Home Loan', 'Residential purchase, construction, or home renovation financing.', 200000, 10000000, 36, 240, 8.25, 10.25,
   '[{"category":"Identity Documents","label":"Synthetic Identity Reference"},{"category":"Income Documents","label":"Income & Bank Statement"},{"category":"Supporting Documents","label":"Property Valuation Summary"}]'::jsonb,
   '[{"category":"Employment Documents","label":"Employment Tenure Letter"}]'::jsonb),
  ('MED', 'Medical / Emergency Loan', 'Rapid, transparent credit for urgent medical and hospital expenses.', 10000, 1000000, 6, 36, 9.00, 12.50,
   '[{"category":"Identity Documents","label":"Synthetic Identity Reference"},{"category":"Supporting Documents","label":"Hospital Estimate / Bill"}]'::jsonb,
   '[{"category":"Income Documents","label":"Income Proof"}]'::jsonb),
  ('AGR', 'Agriculture Loan', 'Seasonal crop inputs, irrigation, and farm mechanization support.', 15000, 2500000, 6, 60, 7.50, 9.50,
   '[{"category":"Identity Documents","label":"Synthetic Identity Reference"},{"category":"Supporting Documents","label":"Land / Crop Cultivation Record"}]'::jsonb,
   '[{"category":"Income Documents","label":"Mandi / Cooperative Receipt"}]'::jsonb),
  ('VEH', 'Vehicle Loan', 'Two-wheeler and four-wheeler purchase financing with clear EMI terms.', 30000, 3000000, 12, 72, 9.00, 12.00,
   '[{"category":"Identity Documents","label":"Synthetic Identity Reference"},{"category":"Income Documents","label":"Income Proof"},{"category":"Supporting Documents","label":"Dealer Proforma Invoice"}]'::jsonb,
   '[{"category":"Employment Documents","label":"Employment Confirmation"}]'::jsonb)
ON CONFLICT (code) DO NOTHING;
