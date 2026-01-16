import connection from "../knex/connection.js";
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import multer from 'multer';
import authenticateToken from "./Middleware/index.js";
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import { sendMail } from '../methods/utils/mailer.js';
import blockDemoUser from "./Middleware/blockDemoUser.js";
import fs from "fs";

dotenv.config();

// 🔐 RSA anahtarlarını ENV üzerinden al
const privateKeyPath = process.env.JWT_PRIVATE_KEY_PATH;
const publicKeyPath = process.env.JWT_PUBLIC_KEY_PATH;

const privateKey = fs.readFileSync(privateKeyPath, "utf8");
const publicKey = fs.readFileSync(publicKeyPath, "utf8");

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });


function methods(app) {
    //Giriş İşlemleri - Yeni tablo yapısına uyarlandı
    app.post("/api/login", async (req, res) => {
        try {
            const { email, password } = req.body;

            if (!email || !password) {
                return res
                    .status(400)
                    .json({ error: "E-posta ve şifre gereklidir", status: "error" });
            }

            // Kullanıcıyı email ile ara
            const user = await connection('users')
                .join('organizations', 'users.organization_id', 'organizations.id')
                .select(
                    'users.id',
                    'users.name',
                    'users.email',
                    'users.password_hash',
                    'users.role',
                    'users.is_active',
                    'organizations.id as organization_id',
                    'organizations.name as organization_name'
                )
                .where('users.email', email)
                .first();

            if (!user) {
                return res.status(400).json({
                    error: "E-posta veya şifre hatalı",
                    status: "error",
                });
            }

            if (!user.is_active) {
                return res.status(403).json({
                    error: "Hesabınız devre dışıdır. Destek ile iletişime geçiniz.",
                    status: "error",
                });
            }

            // Şifre kontrol
            const passwordMatch = await bcrypt.compare(password, user.password_hash);
            
            if (!passwordMatch) {
                return res.status(400).json({
                    error: "E-posta veya şifre hatalı",
                    status: "error",
                });
            }

            // 🔐 RS256 ile token oluşturma
            const token = jwt.sign(
                {
                    userId: user.id,
                    organizationId: user.organization_id,
                    email: user.email,
                    role: user.role,
                },
                privateKey,
                {
                    algorithm: "RS256",
                    expiresIn: "24h",
                }
            );

            return res.status(200).json({
                status: "success",
                message: "Giriş başarılı",
                token: token,
                userid: user.id,
                username: user.name,
                userRole: user.role,
                userEmail: user.email,
                organizationId: user.organization_id,
                organizationName: user.organization_name,
            });

        } catch (error) {
            console.error("Login error:", error);
            return res
                .status(500)
                .json({ error: "Sunucu hatası", status: "error" });
        }
    });

    // Paketleri listele (public)
    app.get('/api/packages', async (req, res) => {
        try {
            const packages = await connection('packages')
                .where('is_active', true)
                .select('id', 'name', 'price', 'billing_period', 'max_staff', 'features');
            
            // JSON stringini parse et
            const parsedPackages = packages.map(pkg => ({
                ...pkg,
                features: typeof pkg.features === 'string' ? JSON.parse(pkg.features) : pkg.features
            }));
            
            return res.status(200).json(parsedPackages);
        } catch (error) {
            console.error('Paketler çekilirken hata:', error);
            return res.status(500).json({ error: 'Sunucu hatası oluştu' });
        }
    });

    // HR Offices listesini çekme endpointi
    app.get('/api/hr_offices', async (req, res) => {
        try {
            const offices = await connection('hr_offices').select('*');
            return res.status(200).json(offices);
        } catch (error) {
            console.error('HR Offices API error:', error);
            return res.status(500).json({ error: 'Sunucu hatası oluştu' });
        }
    });

    app.get('/api/public_hr_offices', async (req, res) => {
        try {
            const offices = await connection('hr_offices').select('id', 'clinic_id', 'name');
            return res.status(200).json(offices);
        } catch (error) {
            console.error('HR Offices API error:', error);
            return res.status(500).json({ error: 'Sunucu hatası oluştu' });
        }
    });

    // Yeni Kayıt İşlemleri
    // Adım 1: Organizasyon ve Kullanıcı Kayıt
    app.post('/api/register', async (req, res) => {
        try {
            const {
                // Organizasyon
                organization_name,
                contact_person,
                email,
                phone,
                address,
                city,
                tax_number,
                // Paket
                package_id,
                // Kullanıcı
                name,
                password,
                passwordConfirm,
            } = req.body;

            // Validasyon
            if (!organization_name || !contact_person || !email || !name || !password) {
                return res.status(400).json({
                    error: 'Tüm gerekli alanları doldurunuz',
                    status: 'error'
                });
            }

            if (password !== passwordConfirm) {
                return res.status(400).json({
                    error: 'Şifreler eşleşmiyor',
                    status: 'error'
                });
            }

            if (password.length < 6) {
                return res.status(400).json({
                    error: 'Şifre en az 6 karakter olmalıdır',
                    status: 'error'
                });
            }

            // Email kontrol
            const existingOrg = await connection('organizations')
                .where('email', email)
                .first();

            const existingUser = await connection('users')
                .where('email', email)
                .first();

            if (existingOrg || existingUser) {
                return res.status(400).json({
                    error: 'Bu email zaten kayıtlıdır',
                    status: 'error'
                });
            }

            // Paket kontrol
            const packageExists = await connection('packages')
                .where('id', package_id)
                .first();

            if (!packageExists) {
                return res.status(400).json({
                    error: 'Seçilen paket bulunamadı',
                    status: 'error'
                });
            }

            // İşlem başlat
            const trx = await connection.transaction();

            try {
                // Abonelik dönemini hesapla (30 gün)
                const subscriptionStart = new Date();
                const subscriptionEnd = new Date(subscriptionStart);
                subscriptionEnd.setDate(subscriptionEnd.getDate() + 30);

                // 1. Organizasyon oluştur (aktif olarak, ödeme yapılmış gibi)
                const [organizationId] = await trx('organizations').insert({
                    package_id: package_id,
                    name: organization_name,
                    contact_person: contact_person,
                    email: email,
                    phone: phone || null,
                    address: address || null,
                    city: city || null,
                    tax_number: tax_number || null,
                    status: 'active', // 🟢 Aktif
                    subscription_start: connection.fn.now(),
                    subscription_end: subscriptionEnd.toISOString(),
                    created_at: connection.fn.now(),
                    updated_at: connection.fn.now(),
                });

                // 2. Şifreyi hash'le
                const passwordHash = await bcrypt.hash(password, 10);

                // 3. Owner kullanıcı oluştur
                const [userId] = await trx('users').insert({
                    organization_id: organizationId,
                    name: name,
                    email: email,
                    password_hash: passwordHash,
                    role: 'owner',
                    is_active: true,
                    created_at: connection.fn.now(),
                    updated_at: connection.fn.now(),
                });

                // 4. Ödeme kaydı oluştur (başarılı olarak)
                await trx('payments').insert({
                    organization_id: organizationId,
                    package_id: package_id,
                    amount: packageExists.price,
                    currency: 'TRY',
                    payment_method: 'manual_approval',
                    payment_status: 'success', // 🟢 Başarılı
                    provider: 'demo',
                    provider_ref: `DEMO-${organizationId}-${Date.now()}`,
                    paid_at: connection.fn.now(),
                    created_at: connection.fn.now(),
                    updated_at: connection.fn.now(),
                });

                await trx.commit();

                // 5. JWT token oluştur
                const token = jwt.sign(
                    {
                        userId: userId,
                        organizationId: organizationId,
                        email: email,
                        role: 'owner',
                    },
                    privateKey,
                    {
                        algorithm: 'RS256',
                        expiresIn: '24h',
                    }
                );

                return res.status(201).json({
                    status: 'success',
                    message: 'Kayıt işlemi başarılı! Hoş geldiniz.',
                    token: token,
                    organization: {
                        id: organizationId,
                        name: organization_name,
                        status: 'active',
                        subscription_end: subscriptionEnd,
                    },
                    user: {
                        id: userId,
                        name: name,
                        email: email,
                        role: 'owner',
                    },
                    nextStep: 'dashboard',
                });

            } catch (error) {
                await trx.rollback();
                console.error('Transaction error during registration:', error);
                throw error;
            }

        } catch (error) {
            console.error('Kayıt hatası:', error);
            return res.status(500).json({
                error: 'Sunucu hatası oluştu: ' + error.message,
                status: 'error'
            });
        }
    });

    // Eski register endpoint (backward compatibility)
    app.post('/api/register-old', (req, res) => {
        try {
            const { name, surname, username, password, passwordAgain, email } = req.body;
            if (name === '' || surname === '' || username === '' || password === '' || email === '') {
                return res.status(400).json({ error: 'Kullanıcı adı, sifre ve email gereklidir', status: 'error' });
            }

            if (password !== passwordAgain) {
                return res.status(400).json({ error: 'Sifreler uyusmuyor', status: 'error' });
            }

            connection.select().from('users').where('uname', username).orWhere('email', email).then((user) => {
                if (user.length > 0) {
                    return res.status(400).json({ error: 'Kullanıcı adı ya da email zaten kayıtlı', status: 'error' });
                }

                bcrypt.hash(password, 10, (err, hash) => {
                    if (err) {
                        return res.status(400).json({ error: 'Kullanıcı adı ya da email zaten kayıtlı', status: 'error' });
                    }

                    const token = jwt.sign({ username: username }, 'secret', { expiresIn: '24h' });
                    connection('users').insert({ name: name, surname: surname, uname: username, password: hash, email: email, role: '1', active: '1' }).then(() => {
                        var response = {
                            status: 'success',
                            message: 'Kayıt islemi tamamlandı.',
                            token: token
                        }
                        return res.status(200).json(response);
                    });
                });
            });
        } catch (error) {
            console.error(error);
            return res.status(500).json({ error: 'Sunucu hatası', status: 'error' });
        }
    });

    //TEXT alana Resim kaydetme
    app.post('/api/upload-profile-picture', authenticateToken, blockDemoUser, upload.single('picture'), (req, res) => {
        try {
            if (!req.file) {
                return res.status(400).json({ error: 'Lütfen bir resim dosyası seçiniz', status: 'error' });
            }

            const { userId } = req.body;
            const allowedTypes = ['image/jpeg', 'image/png']; // İzin verilen dosya türleri

            if (!allowedTypes.includes(req.file.mimetype)) {
                return res.status(400).json({ error: 'Sadece JPG veya PNG formatında resim dosyaları yüklenebilir', status: 'error' });
            }

            // Base64 formatına dönüştürmek için
            const base64Image = req.file.buffer.toString('base64');

            // Veritabanına kaydetme işlemi
            connection('users')
                .where('id', userId)
                .update({ picture: base64Image }) // Yeni blob türündeki alana base64 formatında resmi kaydet
                .then(() => {
                    return res.status(200).json({ status: 'success', message: 'Profil resmi başarıyla güncellendi' });
                })
                .catch((error) => {
                    console.error('Profil resmi güncellenirken bir hata oluştu:', error);
                    return res.status(500).json({ error: 'Sunucu hatası', status: 'error' });
                });

        } catch (error) {
            console.error('Profil resmi yüklenirken bir hata oluştu:', error);
            return res.status(500).json({ error: 'Sunucu hatası', status: 'error' });
        }
    });

    //Porifl resmini veri tabanından çekme islemi
    app.get('/api/get-profile-picture/:userid', authenticateToken, (req, res) => {
        const { userid } = req.params; // Parametre adını userid olarak değiştirin

        // Veritabanından kullanıcıyı id'ye göre sorgula
        connection.select('picture').from('users').where('id', userid).then((user) => {
            if (user.length === 0) {
                return res.status(404).json({ error: 'Kullanıcı bulunamadı', status: 'error' });
            }

            // Kullanıcının profil resmini base64 formatında frontend'e gönder
            if (!user[0].picture) {
                return res.status(404).json({ error: 'Profil resmi bulunamadı', status: 'error' });
            }

            const profileImage = user[0].picture.toString('base64');

            return res.status(200).json({ status: 'success', profileImage });
        }).catch((error) => {
            console.error('Profil resmi getirilirken bir hata oluştu:', error);
            return res.status(500).json({ error: 'Sunucu hatası', status: 'error' });
        });
    });

    //Profili günceller
    app.post('/api/update-profile', authenticateToken, blockDemoUser, upload.single('picture'), (req, res) => {
        try {
            const { userId, name, surname, password, phone, email, sex, birthdate, identity, pass_number, address, nationality, language, dark_mode, theme } = req.body;

            if (req.file) {
                const allowedTypes = ['image/jpeg', 'image/png'];
                if (!allowedTypes.includes(req.file.mimetype)) {
                    return res.status(400).json({ error: 'Sadece JPG veya PNG formatında resim dosyaları yüklenebilir', status: 'error' });
                }
            }

            const updateData = {
                name,
                surname,
                password,
                phone,
                email,
                sex,
                birthdate,
                identity,
                pass_number,
                address,
                nationality,
                language,
                dark_mode,
                theme
            };

            if (req.file) {
                const base64Image = req.file.buffer.toString('base64');
                updateData.picture = base64Image;
            }

            connection('users')
                .where('id', userId)
                .update(updateData)
                .then(() => {
                    return res.status(200).json({ status: 'success', message: 'Profil başarıyla güncellendi' });
                })
                .catch((error) => {
                    console.error('Profil güncellenirken bir hata oluştu:', error);
                    return res.status(500).json({ error: 'Sunucu hatası', status: 'error' });
                });

        } catch (error) {
            console.error('Profil güncellenirken bir hata oluştu:', error);
            return res.status(500).json({ error: 'Sunucu hatası', status: 'error' });
        }
    });

    //Kullanıcı bilgilerini veri tabanından çekme islemi - Yeni tablo yapısına uyarlandı
    app.get('/api/getUser', authenticateToken, async (req, res) => {
        try {
            const userid = req.query.id || req.user.userId;
            let profileImage = null;

            const user = await connection('users')
                .where('id', userid)
                .first();

            if (!user) {
                return res.status(404).json({ error: 'Kullanıcı bulunamadı', status: 'error' });
            }

            if (user.picture) {
                profileImage = user.picture.toString('base64');
            }

            const response = {
                id: user.id,
                name: user.name,
                email: user.email,
                picture: profileImage,
                role: user.role,
                is_active: user.is_active,
                organization_id: user.organization_id,
                language: user.language || 'tr',
                dark_mode: user.dark_mode || false,
                theme: user.theme || 'indigo'
            };

            return res.status(200).json({ status: 'success', user: response });
        } catch (error) {
            console.error('Kullanıcı bilgileri getirilirken bir hata oluştu:', error);
            return res.status(500).json({ error: 'Sunucu hatası', status: 'error' });
        }
    });

    app.post('/api/change-password', authenticateToken, blockDemoUser, (req, res) => {
        const { userid, oldPassword, password, passwordAgain } = req.body;

        connection.select('password').from('users').where('id', userid).then((user) => {

            if (password !== passwordAgain) {
                return res.status(400).json({ error: 'Yeni sifreler uyusmuyor', status: 'error', message: 'Yeni sifreler uyusmuyor!' });
            }

            const hashedOldPassword = user[0].password;
            bcrypt.compare(oldPassword, hashedOldPassword, (err, result) => {
                if (err || !result) {
                    return res.status(400).json({ error: 'Gecersiz eski sifre', status: 'error', message: 'Gecersiz eski sifre!' });
                }

                const hashedNewPassword = bcrypt.hashSync(password, 10);
                connection('users').where('id', userid).update({ password: hashedNewPassword }).then(() => {
                    return res.status(200).json({ status: 'success', message: 'Sifre başarıyla değiştirildi!' });
                }).catch((error) => {
                    console.error('Sifre değiştirilirken bir hata oluştu:', error);
                    return res.status(500).json({ error: 'Sunucu hatası', status: 'error', message: 'Sifre değiştirilirken bir hata oluştu!' });
                });
            });
        }).catch((error) => {
            console.error('Sifre değiştirilirken bir hata oluştu:', error);
            return res.status(500).json({ error: 'Sunucu hatası', status: 'error', message: 'Sifre değiştirilirken bir hata oluştu!' });
        });
    });

    //Akışları getirir.
    //Akışları getirir.
    app.get('/api/feeds', authenticateToken, async (req, res) => {
        try {
            const userOffId = req.user.off_id;
            const { category } = req.query;

            const baseSelect = [
                connection.raw("CONCAT(u.name, ' ', u.surname) as user_name"),
                'f.title',
                'f.icon',
                'f.color',
                connection.raw("DATE_FORMAT(f.created_at, '%Y-%m-%d %H:%i:%s') as created_at")
            ];

            let query = connection('feeds as f')
                .leftJoin('users as u', 'f.user_id', 'u.id')
                .select(baseSelect)
                .where('f.off_id', userOffId)
                .whereRaw('DATE(f.created_at) = CURDATE()')
                .orderBy('f.created_at', 'desc')
                .limit(50);

            if (category === 'payments') {
                query.where('f.reference_table', 'patient_revenues');
            }

            if (category === 'appointment') {
                query.where('f.reference_table', 'appointment_process');
            }

            if (category === 'service') {
                query
                    .join('patient_process as pp', function () {
                        this.on('f.reference_id', '=', 'pp.id')
                            .andOn('f.reference_table', '=', connection.raw('?', ['patient_process']));
                    })
                    .where('pp.row_type', 'H');
            }

            if (category === 'vaccine') {
                query
                    .join('patient_process as pp', function () {
                        this.on('f.reference_id', '=', 'pp.id')
                            .andOn('f.reference_table', '=', connection.raw('?', ['patient_process']));
                    })
                    .join('materials as m', 'pp.process_id', 'm.id')
                    .where('pp.row_type', 'M')
                    .where('m.category', 5);
            }

            if (category === 'stock') {
                query
                    .join('patient_process as pp', function () {
                        this.on('f.reference_id', '=', 'pp.id')
                            .andOn('f.reference_table', '=', connection.raw('?', ['patient_process']));
                    })
                    .join('materials as m', 'pp.process_id', 'm.id')
                    .where('pp.row_type', 'M')
                    .where(function () {
                        this.whereNull('m.category').orWhere('m.category', '!=', 5);
                    });
            }

            const feeds = await query;
            return res.json(feeds);

        } catch (error) {
            console.error('Feeds çekilirken hata:', error);
            res.status(500).json({ error: 'Akış verileri çekilirken hata oluştu' });
        }
    });

    app.get("/api/dashboardStats", authenticateToken, async (req, res) => {
        try {
            const userOffId = req.user.off_id;
            const [appCompleted] = await connection("appointment_process")
                .where("status", "2")
                .where('off_id', userOffId)
                .andWhereRaw("MONTH(start_time) = MONTH(CURRENT_DATE())")
                .andWhereRaw("YEAR(start_time) = YEAR(CURRENT_DATE())")
                .count("* as total");

            const [totalVaccines] = await connection('patient_process as pp')
                .join('materials as m', 'pp.process_id', 'm.id')
                .where('pp.row_type', 'M')
                .where('off_id', userOffId)
                .andWhere('m.category', 5)
                .andWhere('pp.ctime', '>=', connection.raw("DATE_FORMAT(NOW(), '%Y-%m-01')"))
                .sum('pp.count as total');

            const [appointments] = await connection("appointment_process")
                .where('off_id', userOffId)
                .whereRaw("DATE(start_time) = CURRENT_DATE()")
                .count("* as total");

            const [totalPayments] = await connection('patient_revenues')
                .where('off_id', userOffId)
                .where('is_refund', 0)
                .andWhere('ctime', '>=', connection.raw("DATE_FORMAT(NOW(), '%Y-%m-01')"))
                .sum('amount as total');

            res.json({
                appCompleted: appCompleted?.total || 0,
                vaccines: totalVaccines?.total || 0,
                appointments: appointments?.total || 0,
                payments: totalPayments?.total || 0,
            });
        } catch (error) {
            console.error("Dashboard stats error:", error);
            res.status(500).json({ message: "Sunucu hatası" });
        }
    });

    // Organizasyon detaylarını getir (owner verification)
    app.get('/api/organization/:id', authenticateToken, async (req, res) => {
        try {
            const { id } = req.params;
            
            // Token'daki organizationId ile parametreyi kontrol et
            if (req.user.organizationId !== parseInt(id)) {
                return res.status(403).json({
                    error: 'Bu organizasyona erişim yetkiniz yoktur',
                    status: 'error'
                });
            }

            const organization = await connection('organizations')
                .where('id', id)
                .first();

            if (!organization) {
                return res.status(404).json({
                    error: 'Organizasyon bulunamadı',
                    status: 'error'
                });
            }

            const payment = await connection('payments')
                .where('organization_id', id)
                .orderBy('created_at', 'desc')
                .first();

            return res.status(200).json({
                status: 'success',
                organization,
                payment
            });
        } catch (error) {
            console.error('Organizasyon getirme hatası:', error);
            return res.status(500).json({
                error: 'Sunucu hatası oluştu',
                status: 'error'
            });
        }
    });

    //mail sistemde kayıtlı mı kontorolü
    app.get('/api/mailControl', (req, res) => {
        //mail users tablosunda varmı kontrol et
        const { email } = req.query;
        connection.select().from('users').where('email', email).then((user) => {
            if (user.length > 0) {
                return res.status(200).json({ exists: true });
            } else {
                return res.status(200).json({ exists: false });
            }
        }).catch((error) => {
            console.error('Mail kontrol hatası:', error);
            return res.status(500).json({ error: 'Sunucu hatası', status: 'error' });
        });
    });


    //mail apisi
    app.post('/api/sendDemoRequest', blockDemoUser, async (req, res) => {
        const { name, email, phone, message, plan } = req.body;

        try {
            await sendMail({
                to: "ynsmratay@gmail.com",
                subject: 'VetCare | Yeni Demo Talebi',
                html: `
          <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f4f5fb;padding:24px;">
            <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,0.06);overflow:hidden;border:1px solid #eef0f6;">
              <div style="background:linear-gradient(135deg,#59018b,#7a1fa8);padding:18px 22px;color:#fff;">
                <div style="font-size:19px;font-weight:700;">📩 Yeni Demo Talebi</div>
                <div style="opacity:0.85;font-size:13px;">Landing formundan iletildi</div>
              </div>
              <div style="padding:22px; color:#111827; display:grid; row-gap:12px; column-gap:8px; font-size:15px;">
                <div style="display:grid;grid-template-columns:130px 1fr;align-items:center;">
                  <div style="font-weight:600;color:#6b7280;">👤 Ad Soyad</div><div>${name}</div>
                </div>
                <div style="display:grid;grid-template-columns:130px 1fr;align-items:center;">
                  <div style="font-weight:600;color:#6b7280;">📧 E-posta</div><div>${email}</div>
                </div>
                <div style="display:grid;grid-template-columns:130px 1fr;align-items:center;">
                  <div style="font-weight:600;color:#6b7280;">📞 Telefon</div><div>${phone}</div>
                </div>
                <div style="display:grid;grid-template-columns:130px 1fr;align-items:center;">
                  <div style="font-weight:600;color:#6b7280;">📦 Plan</div><div>${plan}</div>
                </div>
                <div style="display:grid;grid-template-columns:130px 1fr;align-items:flex-start;">
                  <div style="font-weight:600;color:#6b7280;">📝 Mesaj</div><div>${message?.trim() || 'Belirtilmedi'}</div>
                </div>
                <div style="margin-top:6px;padding:14px 16px;border-radius:12px;background:linear-gradient(135deg,#f3e8ff,#eef2ff);border:1px solid #e7ddff;">
                  <div style="font-weight:700;color:#4c1d95;margin-bottom:6px;">📌 Otomatik Demo Bilgisi</div>
                  <div style="color:#4b5563;font-size:14px;">Kullanıcı adı: <strong>test</strong> — Şifre: <strong>123</strong></div>
                </div>
              </div>
              <div style="padding:14px 22px;border-top:1px solid #eef0f6;font-size:13px;color:#6b7280;">
                Lütfen en kısa sürede kullanıcıyla iletişime geçiniz.
              </div>
            </div>
          </div>
        `,
                text: `
VetCare - Yeni demo talebi

Ad Soyad : ${name}
E-posta  : ${email}
Telefon  : ${phone}
Plan     : ${plan}
Mesaj    : ${message?.trim() || 'Belirtilmedi'}
Otomatik demo: kullanıcı adı=test şifre=123
        `
            });

            res.status(200).json({ success: true, message: 'Demo talebi gönderildi' });
        } catch (error) {
            console.error('Mail gönderme hatası:', error);
            res.status(500).json({ message: 'Mail gönderme başarısız' });
        }
    });

    // Şifre sıfırlama talebi maili
    app.post('/api/forgot-password-request', async (req, res) => {
        const { email, phone, note } = req.body;

        if (!email) {
            return res.status(400).json({ message: 'E-posta gereklidir', success: false });
        }

        try {
            await sendMail({
                to: "ynsmratay@gmail.com",
                subject: 'VetCare | Şifre Sıfırlama Talebi',
                html: `
          <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f4f5fb;padding:24px;">
            <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,0.06);overflow:hidden;border:1px solid #eef0f6;">
              <div style="background:linear-gradient(135deg,#59018b,#7a1fa8);padding:18px 22px;color:#fff;">
                <div style="font-size:19px;font-weight:700;">🔒 Şifre Sıfırlama Talebi</div>
                <div style="opacity:0.85;font-size:13px;">Login sayfasından iletildi</div>
              </div>
              <div style="padding:22px; color:#111827; display:grid; row-gap:12px; column-gap:8px; font-size:15px;">
                <div style="display:grid;grid-template-columns:130px 1fr;align-items:center;">
                  <div style="font-weight:600;color:#6b7280;">📧 E-posta</div><div>${email}</div>
                </div>
                <div style="display:grid;grid-template-columns:130px 1fr;align-items:center;">
                  <div style="font-weight:600;color:#6b7280;">📞 Telefon</div><div>${phone || 'Belirtilmedi'}</div>
                </div>
                <div style="display:grid;grid-template-columns:130px 1fr;align-items:flex-start;">
                  <div style="font-weight:600;color:#6b7280;">📝 Not</div><div>${note?.trim() || 'Belirtilmedi'}</div>
                </div>
              </div>
              <div style="padding:14px 22px;border-top:1px solid #eef0f6;font-size:13px;color:#6b7280;">
                Lütfen kullanıcıyla iletişime geçip sıfırlama adımlarını paylaşınız.
              </div>
            </div>
          </div>
        `,
                text: `
VetCare - Şifre sıfırlama talebi

E-posta : ${email}
Telefon : ${phone || 'Belirtilmedi'}
Not     : ${note?.trim() || 'Belirtilmedi'}

Lütfen kullanıcıyla iletişime geçip sıfırlama adımlarını paylaşınız.
        `
            });

            res.status(200).json({ success: true, message: 'Talep iletildi' });
        } catch (error) {
            console.error('Şifre talebi mail hatası:', error);
            res.status(500).json({ message: 'Talep gönderilemedi', success: false });
        }
    });

}


export default methods;
