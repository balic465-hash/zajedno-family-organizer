# Zajedno — porodični planer

Mali MVP za zajedničku listu za kupovinu, porodične termine i zadatke. Interfejs je na bosanskom. Možeš ga prvo isprobati lokalno bez računa i bez Supabase povezivanja. Kada budeš spreman, dodaj Supabase za prijavu i sinhronizaciju između uređaja.

## Lokalni pregled — bez Supabasea

Potrebni su Node.js 22+ i npm.

1. Raspakuj projekat i otvori terminal u folderu koji sadrži package.json.
2. Pokreni ove komande:

   npm install
   npm run dev

3. Otvori adresu koju terminal prikaže, najčešće http://localhost:5173.

Komanda je npm install, bez riječi run. U ovom režimu odmah će se otvoriti demo aplikacija s primjerima termina, zadataka i kupovine. Možeš dodavati, uređivati, brisati i označavati stavke. Podaci se čuvaju samo u pregledniku ovog računara. U kartici Porodica možeš vratiti početne demo podatke.

Lokalni pregled ne koristi Supabase, ne traži email ni lozinku i ne sinhronizuje promjene na druge uređaje. Za lokalno testiranje nemoj praviti .env.local datoteku.

## Šta je uključeno

- Lokalni demo koji radi bez online baze
- Registracija i prijava putem emaila i lozinke kada je Supabase povezan
- Kreiranje porodičnog prostora ili pridruživanje pomoću pozivnog koda
- Zajednička lista za kupovinu, termini i zadaci
- Ažuriranja između uređaja putem Supabase Realtime u online režimu
- RLS pravila za ograničavanje podataka na članove domaćinstva
- Responzivan prikaz za telefone i računare
- GitHub Actions workflow za GitHub Pages

Aplikacija ne uključuje fotografije, dokumente, lokaciju, chat, budžete ni vanjske kalendare.

## Kasnije uključivanje online sinhronizacije

Kada budeš spreman da aplikaciju spojiš s internetom:

1. Napravi Supabase projekat na [supabase.com](https://supabase.com/).
2. U Supabase SQL Editoru izvrši migraciju:
   supabase/migrations/20261208000000_family_mvp.sql
3. U Authentication → URL Configuration upiši lokalnu adresu i dozvoljene adrese stranice.
4. U Authentication → Providers provjeri da je Email provider uključen.
5. U Project Settings → API kopiraj Project URL i anon/public key.
6. Napravi .env.local u glavnom folderu projekta i upiši:

   VITE_SUPABASE_URL=https://tvoj-projekat.supabase.co
   VITE_SUPABASE_ANON_KEY=tvoj-javni-anon-ključ

7. Zaustavi i ponovo pokreni lokalni server:

   npm run dev

Kad su obje Supabase vrijednosti prisutne, aplikacija će se otvoriti u online režimu. Nikad ne stavljaj service_role ključ u web aplikaciju. Koristi samo javni anon/publishable ključ; pristup podacima ograničavaju RLS pravila iz migracije.

## Kasnije objavljivanje na GitHub Pages

1. Napravi novi GitHub repozitorij za ovaj projekat. Nemoj koristiti repozitorij Label aplikacije.
2. Dodaj sadržaj mape projekta u novi repozitorij i pushaj ga na granu main.
3. U repozitoriju otvori Settings → Secrets and variables → Actions i dodaj:
   - Secret VITE_SUPABASE_URL sa Supabase Project URL vrijednošću.
   - Secret VITE_SUPABASE_ANON_KEY sa javnim anon/publishable ključem.
4. Otvori Settings → Pages i postavi Build and deployment source na GitHub Actions.
5. Workflow će automatski izgraditi i objaviti aplikaciju nakon pushanja na main.
6. Za GitHub korisnički repozitorij naziva username.github.io dodaj repository variable GITHUB_PAGES_BASE_PATH sa vrijednošću /. Za običan projektni repozitorij putanja se postavlja automatski.

Supabase Authentication → URL Configuration mora sadržavati objavljeni GitHub Pages URL kao dozvoljeni redirect. Ako Supabase ključevi nisu postavljeni u GitHub Secrets, objavljena stranica ostaje u lokalnom demo režimu i neće sinhronizovati podatke.

## Privatnost i testiranje

Lokalni demo čuva podatke u pregledniku koji koristiš. Online režim čuva porodične podatke na Supabase projektu; GitHub Pages služi samo statičku stranicu i programski kod. U online režimu svi uređaji čitaju i mijenjaju zajedničke zapise, a RLS ograničava pristup članovima istog porodičnog prostora.

Pozivni kod daje pristup porodičnom prostoru. Ovaj MVP ne omogućava promjenu koda ili uklanjanje pojedinačnog člana, pa kod dijeli samo s osobama kojima vjeruješ. Prije javnog komercijalnog izdanja pripremi pravila privatnosti, brisanje računa/prostora i postupanje sa zahtjevima za podatke.
