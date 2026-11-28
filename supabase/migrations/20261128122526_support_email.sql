-- Task 1.6: the ministry confirmed the support address (SPEC §12 Q7, 2026-11-28). It's public
-- contact information shown in the app, the legal pages and the store listings, not a secret.
update public.app_config
   set value = '"support@grow365.net"'::jsonb,
       updated_at = now()
 where key = 'support_email';
