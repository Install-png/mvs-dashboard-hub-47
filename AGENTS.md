# Architecture rules
- Read the PTO journal from existing RLS-protected tables and paginate log queries on the server; this preserves access controls without a privileged view.
- Keep journal filters, sorting, and pagination in URL parameters; regional links and browser navigation must restore the same selection.