# Panou Motif

Ce se întâmplă în Motif, pe telefon și pe calculator:

- **Sesizări**: reclamațiile, sugestiile și restul mesajelor de pe pagina de suport, cu răspuns pe mail (de pe support@motif.ro) și trimiterea la Claude.
- **Tichete**: ce e de făcut, scos dintr-o sesizare, dintr-un raport sau scris de mână. Fiecare are o stare (nou / în lucru / gata) și o prioritate (mică / normală / mare).
- **Plan**: lista ta, scrisă de mână: ce urmează (în ordinea pe care o alegi) și ce e gata.
- **Rapoarte**: Claude se uită la cifre și la ce scriu clienții și spune cum merge Motif și ce se poate îmbunătăți. Din fiecare propunere faci un tichet dintr-o apăsare.
- **Trafic, Clienți, Aplicația**: la fel ca în vechiul admin de pe cnc.motif.ro/admin/.

Panoul ia locul adminului de pe cnc.motif.ro/admin/.

## Unde sunt datele

Nicăieri aici. Pagina e publică, dar nu are nicio dată și nicio cheie secretă. După ce intri cu contul Motif, totul vine prin funcția `admin` din Supabase. Funcția verifică întâi că ești pe lista de admini (`ADMIN_EMAILS`). Tabelele noi (tichete, plan) sunt închise pentru oricine altcineva: le citește și le scrie doar funcția.

Rapoartele le scrie Claude pe Mac, prin Veghe, pe abonamentul tău, pe aceeași coadă ca sarcinile din sesizări (`claude_tasks` → `claude-bridge` → `tools/veghe-bridge`). Nu există nicio cheie Claude API.

Culorile și literele vin direct din `https://cnc.motif.ro/css/site.css`, deci panoul arată mereu ca site-ul.

## Ce se pune pe server, în ordine

Partea de server stă în repo-ul Motif, pe ramura `panou`:

1. **Supabase → SQL Editor**: rulează `supabase/panou.sql`. Adaugă tabelele de tichete și de plan, rapoartele pe coada lui Claude și tipul „Altceva” la sesizări.
2. **Funcțiile**: `supabase functions deploy admin` și `supabase functions deploy feedback`.
3. **Site-ul**: ramura `panou` intră în `main` (pagina de suport cu „Altceva” și linkul `?vizite=nu`).
4. **Panoul**: repo-ul ăsta, publicat pe GitHub Pages (Settings → Pages → Deploy from a branch → `main` / root).
5. Abia după ce panoul merge, se scoate `admin/` din repo-ul Motif.

Pașii 1 și 2 merg înaintea pasului 3: până nu rulează SQL-ul, baza nu primește tipul „Altceva”.

## Adresa

Fiecare pagină de pe `rares006.github.io` (și acolo sunt deja multe) poate citi ce ține browserul pentru celelalte, deci și loginul tău în panou. De-aia panoul ar trebui să stea pe adresa lui, de exemplu **panou.motif.ro**:

1. La firma de domeniu, pentru motif.ro: o înregistrare `CNAME` cu numele `panou`, care duce la `rares006.github.io`.
2. În repo: un fișier `CNAME` cu un singur rând, `panou.motif.ro`.
3. GitHub → Settings → Pages: bifează **Enforce HTTPS** după ce apare certificatul.

## Pe telefon

Deschide panoul în Safari → Partajează → **Adaugă pe ecranul principal**. Pe Android: meniul Chrome → **Instalează aplicația**.

## Probe pe calculator

`index.html` merge și cu date inventate: o pagină de probă pune `window.motifPanouDemo = { email, api(action, payload) }` înainte de `panou.js`. Pagina de probă și datele inventate stau în afara repo-ului.
