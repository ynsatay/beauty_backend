exports.seed = async function (knex) {
  // Önce tabloyu temizle
  await knex("packages").del();

  // Paketleri ekle
  await knex("packages").insert([
    {
      id: 1,
      name: "Başlangıç",
      price: 299.00,
      billing_period: "monthly",
      max_staff: 5,
      features: JSON.stringify([
        "Müşteri Yönetimi",
        "Temel Randevu Sistemi",
        "5 Çalışan"
      ]),
      is_active: true,
    },
    {
      id: 2,
      name: "Profesyonel",
      price: 699.00,
      billing_period: "monthly",
      max_staff: 15,
      features: JSON.stringify([
        "Gelişmiş Raporlar",
        "Sınırsız Randevu",
        "15 Çalışan"
      ]),
      is_active: true,
    },
    {
      id: 3,
      name: "Premium",
      price: 1299.00,
      billing_period: "monthly",
      max_staff: null, 
      features: JSON.stringify([
        "Özel Özellikler",
        "7/24 Destek",
        "Sınırsız Çalışan"
      ]),
      is_active: true,
    },
  ]);
};
