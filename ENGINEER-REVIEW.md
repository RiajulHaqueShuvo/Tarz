# Tarz — Engineering Review (২৪ ডিসেম্বর ২০২৬)

একজন সিনিয়র ইঞ্জিনিয়ারের চোখে পুরো প্রজেক্টের অবস্থা: কী হয়েছে, কতটা ভালো, আর কী বাকি।

## সংক্ষেপে রায়

- **Code ও security:** ছোট দোকানের জন্য ভালো মানের। দাম, stock আর coupon server নিজে হিসাব করে, browser কে বিশ্বাস করে না। Launch test এ ৮২ পাস, ০ ফেইল।
- **Launch এর জন্য রেডি?** এখনো না। আটকে আছে মূলত **content আর setup** এ (আসল product, নম্বর, hosting), code এ না।
- **Production readiness:** আনুমানিক **৭০%**। বাকি ৩০% হলো version control, নতুন অর্ডারের নোটিফিকেশন, অফসাইট backup, size অনুযায়ী stock, আর monitoring।

## কী কী করা হয়েছে

| অংশ | যা আছে |
|---|---|
| Website | Home, Shop (filter/search/sort), Product (gallery, size, pre-order), Cart, Checkout, Track Order, 404, Privacy/Terms/Refund |
| অর্ডার | COD / bKash / Nagad (TrxID), Dhaka ভেতরে-বাইরে delivery charge, free delivery, coupon, WhatsApp এ অর্ডার মেসেজ |
| Backend | Node + Express 5 + SQLite (Node এর ভেতরেরটা)। মাত্র ২টা বাইরের package |
| Admin panel | Dashboard, Orders (Kanban, hold, return, invoice/label), New Order, Products (cost, stock history), Finance (profit), Customers (segment, block), Visitors, Analytics, Inbox, Canvas, Documents, Settings, Activity log |
| Security | Password hash (scrypt), login limit, HttpOnly cookie, CSRF আটকানো, CSP/HSTS header, rate limit, XSS/SQL injection টেস্ট পাস |
| Ops | Daily backup (১৪ দিন), gzip, cache, robots/sitemap, SEO/share preview |

## যা ভালো হয়েছে (keep it)

1. **Server-ই শেষ কথা বলে।** দাম ৳৫ করে পাঠালেও server আসল দাম নেয়। একসাথে ৬টা অর্ডার, stock ৩ → ঠিক ৩টাই হয়।
2. **কম dependency।** শুধু `express` আর `compression`। Update আর security এর ঝামেলা কম।
3. **সব stock পরিবর্তনের ইতিহাস থাকে** (`stock_history`), তাই হিসাব মেলানো যায়।
4. **Database migration নিরাপদ।** নতুন column আসলে পুরনো data নষ্ট হয় না।

## যা বাকি — গুরুত্ব অনুযায়ী

### 🔴 Launch এর আগে অবশ্যই (আপনার কাজ)

| # | কাজ | এখনকার অবস্থা |
|---|---|---|
| 1 | আসল product, ছবি, দাম, stock | ৯টাই demo। কিছু ছবিতে অন্য brand এর watermark |
| 2 | প্রতিটা product এ cost price | ৯টার একটাতেও নেই → profit ভুল দেখাবে |
| 3 | Settings: WhatsApp, bKash, Nagad নম্বর, দোকানের নাম/ফোন/ঠিকানা | সব ফাঁকা → এখন শুধু COD চলে, WhatsApp অর্ডার মেসেজ বন্ধ |
| 4 | Admin password বদলানো, `data/admin-password.txt` মুছে ফেলা | ফাইলটা এখনো আছে |
| 5 | বানানো লেখা বদলানো ("5k+ customers", rating, Our Story) | বদলানো হয়নি |
| 6 | Legal page তিনটা পড়ে ঠিক করা | খসড়া অবস্থায় |
| 7 | Domain + hosting (Node চলে, disk স্থায়ী থাকে) + HTTPS | হয়নি |

### 🟠 Launch এর আগে করা উচিত (engineering, আমি করতে পারি)

| # | সমস্যা | কেন জরুরি | সমাধান |
|---|---|---|---|
| 1 | **Version control (git) নেই** | একটা ভুল edit এ আগের অবস্থায় ফেরার উপায় নেই | `git init` + private GitHub repo |
| 2 | **নতুন অর্ডারে আপনার কাছে কোনো নোটিফিকেশন যায় না** | WhatsApp মেসেজ কাস্টমার Send চাপলে তবেই যায়। না চাপলে অর্ডার চুপচাপ admin এ পড়ে থাকে | Server থেকে Telegram bot (ফ্রি) বা email এ সাথে সাথে নোটিফিকেশন |
| 3 | **Backup একই disk এ** | Server বা disk নষ্ট হলে backup ও যায় | প্রতিদিন backup Google Drive / Backblaze এ পাঠানো |
| 4 | **Stock size অনুযায়ী না** | চুড়ি size এ বিক্রি হয়। 2.4 শেষ হলেও 2.4 অর্ডার নেবে | প্রতি size এর আলাদা stock |
| 5 | **Monitoring নেই** | সাইট বন্ধ হলে আপনি জানবেন না | UptimeRobot (ফ্রি) + error log |
| 6 | **Test গুলো project এ নেই** | ৮৪টা test শুধু আমার temp folder এ, পরে হারিয়ে যাবে | `npm test` হিসেবে project এ রাখা |
| 7 | Public API তে ৮MB পর্যন্ত body নেয় | Spam দিয়ে server ভারী করা যায় | Public এ ছোট limit, শুধু photo upload এ বড় |
| 8 | Upload করা ছবি ছোট করা হয় না | ফোনের ৪-৫MB ছবি সরাসরি গেলে মোবাইলে সাইট ধীর | Upload এর সময় resize + WebP |

### 🟡 প্রথম ১–৩ মাসে (বাংলাদেশের দোকানে যা আসলে টাকা বাঁচায়)

1. **Courier integration** (Steadfast / Pathao / RedX): admin থেকে এক ক্লিকে parcel booking আর tracking।
2. **COD fraud check:** courier এর data দিয়ে কাস্টমারের আগের delivery success rate দেখা। Fake অর্ডারে courier খরচ বাঁচে।
3. **Facebook Pixel + Conversions API:** FB ad চালালে এটা ছাড়া ad ঠিকমতো optimize হয় না।
4. **SMS:** অর্ডার কনফার্ম আর shipped হলে কাস্টমারকে SMS।
5. **Coupon নিয়ম:** মেয়াদ, সর্বনিম্ন অর্ডার, এক নম্বরে একবার।
6. **আসল review:** delivered কাস্টমারদের থেকে review নেওয়া, বানানো rating বাদ।
7. **bKash payment gateway:** merchant account হলে TrxID হাতে মেলাতে হবে না।

### 🟢 পরে, ব্যবসা বড় হলে

- Staff account আলাদা role সহ, আর 2FA।
- দিনে হাজারের বেশি অর্ডার বা একাধিক server লাগলে SQLite থেকে PostgreSQL।
- ছবির জন্য CDN।

## আর্কিটেকচার নিয়ে মত

একটা server + SQLite এই সাইজের দোকানের জন্য **সঠিক পছন্দ**: সস্তা, দ্রুত, বোঝা সহজ। দিনে কয়েকশো অর্ডার আরামে সামলাবে। একমাত্র শর্ত: hosting এ disk স্থায়ী হতে হবে, আর backup অন্য জায়গায় যেতে হবে।

## পরামর্শ: কাজের ক্রম

1. এখনই: 🟠 ১, ২, ৪, ৬, ৭ (git, অর্ডার নোটিফিকেশন, size stock, test, body limit) — আমি করব।
2. আপনি একসাথে: 🔴 ১–৬ (content, নম্বর, password)।
3. Hosting ঠিক হলে: deploy, HTTPS, অফসাইট backup, monitoring, online test।
4. Launch এর পর: courier আর Facebook Pixel দিয়ে শুরু।
