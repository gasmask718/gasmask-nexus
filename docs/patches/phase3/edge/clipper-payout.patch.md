# clipper-payout — no code change needed
It already checks the caller's JWT and allows only owner/admin to *execute* payouts (index.ts lines 28–57). That matches `canExecutePayout`.
A finance manager (accountant) reads balances through RLS with has_finance_access(), which already includes accountant. Do not widen payout execution to accountant.
