
/* ==========================================================================
   base.css — Reset, Variabel Tipografi, Utilitas Dasar & Aksesibilitas
   ========================================================================== */
:root {
  --navy-deep: #071B3A;
  --navy-mid: #0D2752;
  --navy-light: #15376D;
  --gold: #D4AF5F;
  --gold-bright: #F4D78C;
  --gold-dark: #A68334;
  --bg-light: #F5F7FA;
  --surface: #FFFFFF;
  --text-dark: #0F172A;
  --text-muted: #64748B;
  --text-light: #F8FAFC;
  --text-light-muted: #94A3B8;
  --success: #10B981;
  --warning: #F59E0B;
  --danger: #EF4444;
  --info: #3B82F6;
  --radius-sm: 10px;
  --radius-md: 16px;
  --radius-lg: 22px;
  --transition-fast: 180ms cubic-bezier(0.4, 0, 0.2, 1);
  --transition-med: 280ms cubic-bezier(0.4, 0, 0.2, 1);
  --shadow-glow: 0 10px 30px rgba(7, 27, 58, 0.45), 0 0 24px rgba(212, 175, 95, 0.12);
}

*, *::before, *::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html {
  font-size: 16px;
  scroll-behavior: smooth;
  -webkit-tap-highlight-color: transparent;
}

body {
  font-family: 'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  background-color: var(--navy-deep);
  color: var(--text-light);
  min-height: 100vh;
  line-height: 1.5;
  overflow-x: hidden;
}

a {
  color: var(--gold-bright);
  text-decoration: none;
}

button, input, select, textarea {
  font-family: inherit;
  font-size: inherit;
}

img {
  max-width: 100%;
  display: block;
}

.hidden {
  display: none !important;
}

.print-only {
  display: none;
}

.text-gold { color: var(--gold); }
.text-gold-soft { color: var(--gold-bright); opacity: 0.9; }
.text-muted { color: var(--text-light-muted); }
.text-success { color: #34D399; }
.text-danger { color: #F87171; }
.text-warning { color: #FBBF24; }
.text-right { text-align: right; }
.text-center { text-align: center; }

.mt-1 { margin-top: 0.5rem; }
.mt-2 { margin-top: 1rem; }
.mt-3 { margin-top: 1.5rem; }
.mb-1 { margin-bottom: 0.5rem; }
.mb-2 { margin-bottom: 1rem; }

.flex-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.flex-gap {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
