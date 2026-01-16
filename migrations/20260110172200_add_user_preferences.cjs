exports.up = function (knex) {
  return knex.schema.table("users", (table) => {
    // password alanı zaten password_hash olarak var, ama text olarak ekliyoruz eğer ihtiyaç varsa
    // Veya mevcut password_hash'i kontrol et
    table.string("language").defaultTo("tr").nullable();
    table.boolean("dark_mode").defaultTo(false);
    table.string("theme").defaultTo("indigo");
  });
};

exports.down = function (knex) {
  return knex.schema.table("users", (table) => {
    table.dropColumns("language", "dark_mode", "theme");
  });
};
