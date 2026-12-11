# Joyrack marketing site

The product site for venue owners: Home, Features, How it works, Pricing, Contact.
Separate from the customer booking app in `frontend/`.

```bash
cd site
npm install
npm run dev      # http://localhost:5174
npm run build    # static files in site/dist
```

Deploy `site/` as a static site (Vercel config included: every path serves index.html).
Set `VITE_CONTACT_EMAIL` (and `VITE_APP_URL`) from `.env.example` before going live.
Screens in `public/screens/` are real captures of the customer app; re-capture them when the app changes.
