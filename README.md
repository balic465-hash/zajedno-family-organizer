# Zajedno — porodični planer

Mali MVP za zajedničku listu za kupovinu, porodične termine i zadatke. Interfejs je na bosanskom. Podaci se sinhronizuju između prijavljenih članova porodice preko Supabasea.

## Šta je uključeno

- Registracija i prijava putem emaila i lozinke
- Kreiranje porodičnog prostora ili pridruživanje pomoću pozivnog koda
- Zajednička lista za kupovinu, termini i zadaci
- Ažuriranja između uređaja putem Supabase Realtime
- RLS pravila za ograničavanje podataka na članove domaćinstva
- Responzivan prikaz za telefone i računare
- GitHub Actions workflow za GitHub Pages

Aplikacija ne uključuje fotografije, dokumente, lokaciju, chat, budžete ni vanjske kalendare.

## Lokalno pokretanje

Potrebni su Node.js 22+ i npm.

1. Napravi Supabase projekat na [supabase.com](https://supabase.com/).
2. U Supabase SQL Editoru izvrši migraciju:
   supabase/migrations/20261208000000_family_mvp.sql
3. U Supabase Dashboardu otvori Authentication → URL Configuration:
   - Site URL za lokalni razvoj: http://localhost:5173
   - Dodaj URL svoje GitHub Pages stranice u Redirect URLs.
4. U Authentication → Providers provjeri da je Email provider uključen.
5. U Project Settings → API kopiraj Project URL i anon/public key.
6. Kopiraj .env.example u .env.local i upiši vrijednosti:

   VITE_SUPABASE_URL=https://tvoj-projekat.supabase.co
   VITE_SUPABASE_ANON_KEY=tvoj-javni-anon-ključ

7. Pokreni:

   npm install
   npm run dev

Ne koristi service_role ključ u web aplikaciji. Samo javni anon/publishable ključ smije biti izložen u frontendu; pristup podacima ograničavaju RLS pravila iz migracije.

## Objavljivanje na GitHub Pages

1. Napravi novi GitHub repozitorij za ovaj projekat. Nemoj koristiti repozitorij Label aplikacije.
2. Dodaj sadržaj mape family-organizer u novi repozitorij i pushaj ga na granu main.
3. U repozitoriju otvori Settings → Secrets and variables → Actions i dodaj:
   - Secret VITE_SUPABASE_URL sa Supabase Project URL vrijednošću.
   - Secret VITE_SUPABASE_ANON_KEY sa javnim anon/publishable ključem.
4. Otvori Settings → Pages i postavi Build and deployment source na GitHub Actions.
5. Workflow će automatski izgraditi i objaviti aplikaciju nakon pushanja na main.
6. Ako koristiš prilagođenu domenu ili GitHub korisnički repozitorij naziva username.github.io, dodaj repository variable GITHUB_PAGES_BASE_PATH sa vrijednošću /. Za običan projektni repozitorij workflow koristi /naziv-repozitorija/ automatski.

Supabase Authentication → URL Configuration mora sadržavati objavljeni GitHub Pages URL kao dozvoljeni redirect.

## Kako testirati s porodicom

1. Napravi račun.
2. Kreiraj porodični prostor i podijeli pozivni kod privatno.
3. Druga osoba napravi svoj račun, odabere “Imam pozivni kod” i unese kod.
4. Dodajte listu, termin ili zadatak na jednom uređaju i provjerite da se pojavi na drugom.

Pozivni kod je pristup vašem prostoru. Ovaj MVP ne omogućava promjenu koda ili uklanjanje pojedinačnog člana, pa kod dijeli samo s osobama kojima vjeruješ. Za javni test koristi samo neosjetljive nazive i podatke. Za brisanje testnih podataka koristi Supabase Dashboard.

## Struktura

- src/App.tsx — korisnički interfejs i funkcije
- src/style.css — vizuelni stil i responzivni prikaz
- src/supabase.ts — Supabase konfiguracija
- supabase/migrations — tabele, funkcije i sigurnosna pravila
- .github/workflows/deploy.yml — GitHub Pages deployment

## O privatnosti i sinhronizaciji

Aplikacija čuva podatke na Supabase projektu; GitHub Pages služi samo statičku stranicu i programski kod. Podaci se sinhronizuju zato što svi uređaji čitaju i mijenjaju iste zapise u Supabase bazi. RLS ograničava pristup na prijavljene članove istog porodičnog prostora.

Izaberi EU regiju prilikom kreiranja Supabase projekta ako je dostupna i odgovara tvojim potrebama. Ovo je prototip za testiranje, ne gotov proizvod s kompletnim pravnim dokumentima i procesom podrške. Prije javnog komercijalnog izdanja pripremi pravila privatnosti, brisanje računa/prostora i postupanje sa zahtjevima za podatke.

