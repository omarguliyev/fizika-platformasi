# RFO Fizika Platformu

Azərbaycan Respublikası Fənn Olimpiadası (RFO) — fizika hazırlığı üçün müasir təhsil platforması.

## Layihə haqqında

Bu layihə şagirdlərin RFO Fizika olimpiadasına hazırlanmasını asanlaşdırmaq üçün hazırlanmışdır.

Əsas imkanlar:

* **Müasir interfeys** — Azərbaycan dilində təmiz və istifadəçi dostu dizayn
* **İki səviyyə** — Junior (8–9-cu sinif) və Senior (10–11-ci sinif) bölmələri
* **Resurs kitabxanası** — PDF-lər, kitablar, testlər və digər tədris materialları
* **Keçmiş RFO məsələləri** — İllər üzrə təşkil edilmiş olimpiada materialları
* **Süni intellekt köməkçisi** — Fizika məsələləri üzrə AI dəstəyi
* **Admin paneli** — Resursların və platformanın idarə edilməsi
* **Axtarış və filtrləmə** — Resursları tez tapmaq üçün axtarış sistemi
* **Mobil uyğunluq** — Desktop, planşet və mobil cihazlar üçün responsive dizayn

## Quraşdırma

1. Asılılıqları yükləyin və `.env.example` faylını `.env.local` kimi kopyalayın:

```bash
npm install
cp .env.example .env.local
```

2. `.env.local` daxilində Supabase layihəsinin URL və publishable key dəyərlərini təyin edin. Qonaqların private Storage bucket-də saxlanan yayımlanmış PDF-ləri açması, həmçinin admin istifadəçi idarəetməsi üçün serverdə service-role açarı da tələb olunur:

```text
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
```

`SUPABASE_SERVICE_ROLE_KEY` məxfi server açarıdır: onu heç vaxt `NEXT_PUBLIC_*` dəyişənində, brauzer kodunda və ya Git-ə göndərilən faylda saxlamayın. `.env.local` Git tərəfindən izlənilmir.

3. Tətbiqi işə salın:

```bash
npm run dev
```

### Hazırkı məlumat bazası keçidi

Supabase Auth hesabların qeydiyyatı və girişini, Supabase Postgres isə profilləri, kateqoriyaları, resurs metadatasını, RFO il/mərhələ kataloqunu və yarışları idarə edir. Yarış sualları və cavabların qiymətləndirilməsi də Supabase üzərindən aparılır. Resurs faylları Supabase Storage-da saxlanılır. Testlər, ümumi suallar, ictimai profillərin cavab tarixçəsi və AI tarixçəsi hələ Prisma/SQLite istifadə edir; XP reytinqi, istifadəçi siyahısı və ictimai profillərdəki XP isə Supabase profillərindən oxunur.

İstifadəçi rəyləri Prisma verilənlər bazasında saxlanılır və admin panelinin **Rəy və mesajlar** bölməsində görünür. Yeni mühitdə bu cədvəli yaratmaq üçün `npx prisma migrate deploy` işlədin; production-da `DATABASE_URL` davamlı verilənlər bazasına yönəlməlidir.

Ana səhifəyə, tədris materiallarına, yayımlanmış kontestlərə və məsələ arxivinə hesab olmadan baxmaq olar. Kontestə qoşulmaq və cavab göndərmək üçün giriş tələb olunur; giriş ekranı istifadəçini başladığı səhifəyə qaytarır. Yayımlanmış resurs faylları qonaqlar üçün də açıqdır.

Mövcud Prisma/SQLite bazası və lokal fayllar avtomatik köçürülmür və silinmir. Onları ayrıca yoxlamadan miqrasiya etməyin. Supabase migration-ları uzaq layihəyə tətbiq edilməyib. Mövcud migration fayllarının CLI migration tarixçəsi ilə uyğunluğu təsdiqlənməyib; migration tətbiq etməzdən əvvəl Supabase Dashboard-da canlı sxemi və migration tarixçəsini yoxlayın, backup alın və uyğun migration-ları tətbiq edin. Qeydiyyat trigger-i `004_auth_triggers.sql`-də yaradılır; tətbiq `profiles.role` və `profiles.xp` sütunlarından da istifadə edir, bunlar `20261023053102_secure_profile_roles.sql` və `20261023062311_contest_progress_fields.sql` migration-larında yaradılır. Bu migration-lar tətbiq edilməyibsə, qeydiyyat, giriş və profil yoxlaması işləməyə bilər.

Admin panelində kontest yaratmaq və mükafat/reytinq ayarlarını yükləmək üçün `supabase/migrations/20261105174519_performance_based_contest_rewards.sql` migration-ını canlı Supabase layihəsinə tətbiq edin. Bu migration `contest_reward_settings` cədvəlini yaradır və `contests` cədvəlinə `progression_enabled`, `is_rated`, `awards_xp` və `finalized_at` sütunlarını əlavə edir. Eyni migration `profiles` cədvəlinə reytinq sütunlarını da əlavə edir. Migration tətbiq edilməyibsə, mükafat ayarları yüklənməyəcək və kontest yaratmaq uğursuz olacaq. Supabase SQL Editor-də migration faylının tam məzmununu tətbiq edin və sonra Data API schema cache-in yenilənməsini gözləyin. Profil sütunlarının mövcudluğunu belə yoxlayın:

XP tarixçəsi `xp_transactions` audit cədvəlindən oxunur. `supabase/migrations/20261111101445_xp_transaction_ledger.sql` migration-ını tətbiq etdikdən sonra cədvəl cari XP dəyişikliklərini qeydə alacaq və tanınmış köhnə mükafatları tarixçəyə əlavə edəcək. Mənbəyi müəyyənləşdirmək mümkün olmayan qalıq yalnız açılış/uyğunlaşdırma balansı kimi göstərilir; kontest mükafatı kimi uydurulmur. Migration tətbiq olunana qədər profil tarixçəsi tam görünməyə bilər. Tətbiq etməzdən əvvəl canlı sxem və migration tarixçəsini yoxlayın, backup alın və mövcud migration qaydasına uyğun işlədin.

```sql
select column_name
from information_schema.columns
where table_schema = 'public'
  and table_name = 'profiles'
  and column_name in (
    'junior_rating',
    'senior_rating',
    'junior_max_rating',
    'senior_max_rating'
  )
order by column_name;
```

Sorğu dörd sütunun hamısını qaytarmalıdır.

Problem göndərişlərinin işləməsi üçün Supabase Dashboard → SQL Editor-də `supabase/migrations/20261029000000_problem_submissions.sql` faylının SQL məzmununu ayrıca tətbiq edin. Yoxlamaq üçün `select to_regclass('public.problem_submissions');` sorğusu `problem_submissions` qaytarmalıdır. Tətbiq kodunu deploy etmək bu SQL migration-ını uzaq bazada avtomatik icra etmir.

Problemset-də düzgün cavabın həll statusu kimi saxlanması üçün `supabase/migrations/20261102044538_disable_problemset_xp.sql` migration-ını da Supabase Dashboard → SQL Editor-də tətbiq edin. Tətbiq kodu XP vermədən statusu saxlayır; köhnə `complete_problemset_question` funksiyası `p_xp = 0` dəyərini rədd etdiyindən, migration olmadan düzgün cavab yoxlanır, amma tamamlanma qeydə alınmır. Tətbiqdən sonra bunu yoxlayın:

```sql
select pg_get_functiondef(
  'public.complete_problemset_question(uuid,uuid,integer)'::regprocedure
) like '%p_xp < 0%' as accepts_zero_xp;
```

Sorğu `true` qaytarmalıdır. Migration-ı tətbiq etmək üçün əvvəlki Supabase sxeminin uyğun olduğunu və migration-ın artıq tətbiq edilmədiyini yoxlayın.

Kontest yaratmaq və kontestlərdə əl ilə həll qiymətləndirilməsi, ayrıca Problemset cavab açarları və avtomatik nəşr üçün `supabase/migrations/20261103090000_contest_solution_grading_and_problemset_publish.sql` migration-ı tələb olunur. Kontest yaratma sorğusu `publish_to_problemset` sütununu yazır; migration tətbiq olunmayıbsa, admin panel sxemin yenilənməsini bildirəcək və kontest yaratmayacaq. Bu migration mövcud `question_choices.is_correct` sütununu silib cavab açarlarını məhdud cədvəllərə köçürür; canlı sxemi və migration tarixçəsini yoxlayın, backup alın və migration ilə tətbiq kodunun buraxılışını koordinasiya edin. Migration uğursuz olarsa, qalan skript addımlarını kor-koranə davam etdirməyin.

Əl ilə qiymətləndirilən həllərdən qazanılan XP və əvvəl qiymətləndirilmiş həllərin XP-si üçün `supabase/migrations/20261103100000_award_manual_contest_xp.sql` migration-ını `20261103090000_contest_solution_grading_and_problemset_publish.sql` migration-ından sonra tətbiq edin. Backfill təkrar icrada XP-ni ikinci dəfə artırmır. Həll şəkilli suallar üçün ayrıca rubrika daxil etmək lazım deyil; sistem maksimum bala uyğun vahid “Həll balı” meyarı yaradır. Digər kontest sualları Problemset-də eyni cavab formatı və cavab açarından istifadə edir. Yoxlamaq üçün `public.grade_contest_solution(uuid, jsonb, text)` funksiyasının `public.profiles.xp` dəyərini yenilədiyini yoxlayın; canlı bazada migration tarixçəsini və funksiyanın mövcudluğunu əvvəlcədən təsdiqləyin.

Migration `contest-solutions` adlı private Storage bucket-i və sahibliyə/iştiraka bağlı RLS qaydalarını yaradır. Kontestdən sonra Problemset nəşri üçün Supabase layihəsində `pg_cron` genişlənməsi mövcud olmalıdır; migration hər dəqiqə uyğun bitmiş kontestləri yoxlayan işi planlaşdırır. Tətbiqdən sonra yoxlayın:

```sql
select jobname, schedule
from cron.job
where jobname = 'publish-eligible-contest-questions';
```

Sorğu `* * * * *` cədvəli olan bir sətir qaytarmalıdır. `pg_cron` mövcud deyilsə və ya iş görünmürsə, deployment-ı tamamlanmış hesab etməyin; Supabase Database → Extensions və Cron inteqrasiyasını yoxlayın. Kontest sualları yalnız bitmə vaxtı çatdıqdan, kontest və sual nəşrə icazə verdikdən, cavab açarı etibarlı olduqdan sonra Problemset-də görünür.

Əgər səhifələrdə resurs yükləmə xətası görünürsə, Supabase REST API-də `PGRST205` xətası `resources`, `categories` və ya `profiles` cədvəlinin API sxemində tapılmadığını bildirir. Bu, cədvəldə hələ resurs olmamasından fərqlidir: mövcud və boş cədvəl uğurlu sorğu ilə boş siyahı qaytarmalıdır. Table Editor-də cədvəllərin mövcudluğunu, Data API ayarlarında `public` sxeminin açıq olduğunu və migration tarixçəsini yoxlayın. Backup aldıqdan və mövcud sxemlə uyğunluğu təsdiqlədikdən sonra çatışmayan migration-ları layihədəki sıra ilə tətbiq edin; canlı bazaya migration-ları kor-koranə tətbiq etməyin.

Şifrə bərpa e-poçtlarının işləməsi üçün Supabase Dashboard-da **Authentication → URL Configuration → Redirect URLs** siyahısına tətbiqin ünvanını və `${APP_URL}/auth/callback` yolunu əlavə edin (məsələn, lokal inkişaf üçün `http://localhost:3000/auth/callback`). Production mühitində dəqiq production ünvanını əlavə edin. Hosted Supabase layihələrində e-poçt təsdiqi standart olaraq aktiv ola bilər; qeydiyyatdan sonra istifadəçi təsdiq e-poçtundakı linkə keçmədən daxil ola bilməz.

Supabase lokal mühitini işə salmaq üçün Docker tələb olunur. Uzaq layihəni link etməzdən və migration tətbiq etməzdən əvvəl Supabase Dashboard-da mövcud layihə sxemini və migration tarixçəsini yoxlayın.

### Admin hesabı

İstifadəçi `/signup` səhifəsində Supabase Auth hesabı yaradır. Yeni profilin rolu standart olaraq `user` olur və istifadəçi öz rolunu dəyişə bilməz. İlkin admin hesabını layihə sahibi Supabase Dashboard-un SQL Editor-ində təsdiqlənmiş hesab üçün təyin etməlidir:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE id = (
  SELECT id FROM auth.users
  WHERE lower(email) = lower('admin@example.com')
);
```

`admin@example.com` dəyərini admin hesabının e-poçtu ilə əvəz edin. Giriş Supabase Auth hesabına bağlıdır: admin e-poçtu/şifrəsini mənbə kodunda və ya repozitoriyada saxlamayın. Hesabı Supabase Auth-da yaradın və yuxarıdakı SQL ilə rolunu təyin edin. `service_role` açarını və verilənlər bazası parolunu tətbiqin brauzer tərəfinə və ya repozitoriyə əlavə etməyin.

`ADMIN_EMAIL` və `ADMIN_PASSWORD` dəyişənləri, həmçinin `npm run admin:sync` əmri yalnız köhnə Prisma admin qeydi üçündür; onlar `/admin/login` üçün Supabase Auth istifadəçisi yaratmır. Admin girişi işləməsi üçün Supabase Auth-da hesab yaradılmalı, e-poçtu təsdiqlənməli və həmin istifadəçinin `profiles.role` dəyəri `admin` olmalıdır.

`DATABASE_URL` və `UPLOAD_DIR` yalnız hələ Prisma/SQLite istifadə edən köhnə funksiyalar üçün saxlanılır. `GEMINI_API_KEY` AI köməkçisi üçün server tərəfində konfiqurasiya edilir.

## Funksiyalar

### Şagird tərəfi

* Ana səhifədə Junior və Senior bölmələri
* Fizika mövzuları üzrə kateqoriyalar
* Keçmiş RFO imtahanlarının materialları
* PDF-lərə baxış və yükləmə
* Süni intellekt köməkçisi
* Resurs axtarışı və filtrlənməsi

### Admin tərəfi

* Təhlükəsiz giriş sistemi
* Dashboard statistikaları
* Resursların yüklənməsi, redaktəsi və silinməsi
* Kateqoriyaların idarə edilməsi
* RFO illərinin və mərhələlərinin idarə edilməsi
* AI model və prompt parametrləri
* İstifadəçi profillərinin idarə edilməsi

## Texnologiyalar

* **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS
* **Backend:** Next.js API Routes
* **Verilənlər bazası:** Köçürülmüş xüsusiyyətlər üçün Supabase Auth/Postgres; qalan köhnə xüsusiyyətlər üçün SQLite + Prisma
* **AI:** Google Gemini
* **Fayl saxlanması:** Resurslar üçün Supabase Storage; köhnə yükləmə yolları üçün lokal disk

## Layihə strukturu

```text
src/
├── app/
│   ├── (routes)/          # Ana səhifə, Junior, Senior və digər səhifələr
│   ├── admin/             # Admin panel
│   ├── components/        # Yenidən istifadə edilə bilən komponentlər
│   └── lib/               # Yardımçı funksiyalar
├── prisma/                # Verilənlər bazası sxemi və migration-lar
├── public/                # Statik fayllar
└── scripts/               # Quraşdırma və deployment skriptləri
```

## Təhlükəsizlik

API açarları və digər məxfi məlumatlar `.env` faylında saxlanılmalıdır və GitHub-a yüklənməməlidir.

`.env.example` faylı yalnız tələb olunan environment dəyişənlərini göstərmək üçün istifadə olunur.

### AI təminatçısının qurulması

AI açarlarını yalnız server mühit dəyişənlərində saxlayın; onları `NEXT_PUBLIC_*` dəyişənlərinə və ya brauzer koduna yerləşdirməyin. Google AI Studio-da [API açarı yaradın](https://aistudio.google.com/apikey) və açarı server mühitində `GEMINI_API_KEY` dəyişəninə əlavə edin. `GOOGLE_API_KEY` də alternativ olaraq dəstəklənir. `GOOGLE_AI_MODEL` dəstəklənən model seçir və aktiv admin ayarı olmadıqda istifadə olunur; aktiv admin ayarı bu dəyərdən üstündür. Dəstəklənən modellər `gemini-3.8-flash` və `gemini-3.1-flash-lite`-dır. Seçilmiş model 503 qaytararsa, tətbiq digər modeli bir dəfə sınayır. Hər ikisi məşğul olarsa, bir az sonra yenidən cəhd edin. Tətbiq serveri Gemini-yə qoşula bilmədikdə 502, cavab vaxtı bitdikdə 504 qaytarır; server logunda səbəb kodu göstərilir. Dəyişənləri yenilədikdən sonra tətbiqi yenidən başladın və API açarını admin formasına və ya brauzerə daxil etməyin.

30–50 eyni vaxtdakı istifadəçi üçün sorğular Google AI Studio layihəsinin modelə aid sorğu/dəqiqə və token/dəqiqə limitlərindən asılıdır. Bu limitlərə çatmaq 429 və ya 503 xətası yarada bilər; AI Studio-da layihənin faktiki quota və billing vəziyyətini yoxlayın və tətbiqi gözlənilən yük altında sınaqdan keçirin.

Admin AI ayarları Gemini modelini, cavab parametrlərini və mövcud sistem promptunu idarə edir. AI cavablarında qalın (`**mətn**`), kursiv (`*mətn*`) və inline kod formatlaması göstərilir.

## Lisenziya

Ətraflı məlumat üçün `LICENSE` faylına baxın.

## Əlaqə

Layihə ilə bağlı təklif və problemlər üçün GitHub Issues bölməsindən istifadə edə bilərsiniz.
