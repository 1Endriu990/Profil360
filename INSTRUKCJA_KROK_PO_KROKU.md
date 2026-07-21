# PROFIL 360° — wdrożenie Supabase + GitHub Pages

## 1. Supabase
1. Utwórz projekt na Supabase.
2. Authentication → Providers → włącz **Anonymous Sign-Ins**.
3. SQL Editor → New query. Wklej cały plik `supabase/schema.sql` i kliknij Run.
4. Project Settings → API: skopiuj **Project URL** i **Publishable key** (lub anon public).
5. W `config.js` zastąp dwa pola `WSTAW_...`. Nigdy nie wklejaj tam service_role ani klucza OpenAI.

## 2. Funkcja AI
1. Utwórz klucz w panelu OpenAI API. Koszty API są osobne od ChatGPT Plus.
2. Supabase → Edge Functions → Secrets: dodaj `OPENAI_API_KEY`. Opcjonalnie dodaj `OPENAI_MODEL`.
3. Edge Functions → Create/Deploy function. Nazwa dokładnie: `generate-profile`.
4. Wklej kod z `supabase/functions/generate-profile/index.ts` i wdroż. Weryfikację JWT pozostaw włączoną.

## 3. GitHub
1. Utwórz nowe repozytorium, np. `profil-360`.
2. Add file → Upload files. Prześlij **zawartość** tego folderu; `index.html` musi leżeć w katalogu głównym.
3. Commit changes.
4. Settings → Pages → Source: **GitHub Actions**.
5. Actions → poczekaj na zielone wdrożenie.
6. Link będzie miał postać `https://LOGIN.github.io/profil-360/`.

## 4. Używanie
1. Otwórz link i utwórz badanie.
2. Zapisz wygenerowane kody uczestników.
3. Wyślij uczestnikowi link, identyfikator badania i jego kod.
4. Wybór Andrzej → Andrzej jest samooceną; Andrzej → Kuba jest oceną Kuby przez Andrzeja.
5. Odpowiedzi zapisują się po każdym kliknięciu i synchronizują przez Supabase Realtime.
6. Właściciel badania może wygenerować profil AI w zakładce Raporty.

## 5. PWA
Android/Chrome: użyj przycisku instalacji. iPhone/Safari: Udostępnij → Dodaj do ekranu początkowego.

## 6. Ważne
- To narzędzie rozwojowe, nie kliniczna diagnoza.
- Poinformuj uczestników, że odpowiedzi są przechowywane w Supabase, a przy generowaniu raportu trafiają do OpenAI API.
- Jeżeli uczestnik zajął imię na złym urządzeniu, w tabeli `participants` wyczyść jego pole `claimed_by`.
- Po zmianie plików GitHub Actions automatycznie publikuje nową wersję.

Profil360Firmy