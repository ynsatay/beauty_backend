exports.up = function (knex) {
  return knex.schema.createTable("organizations", (table) => {
    table.increments("id").primary();

    table
      .integer("package_id")
      .unsigned()
      .references("id")
      .inTable("packages")
      .onDelete("SET NULL");

    table.string("name").notNullable();
    table.string("contact_person").notNullable();
    table.string("email").notNullable().unique();
    table.string("phone");
    table.text("address");
    table.string("city");
    table.string("tax_number");

    table
      .enum("status", ["pending_payment", "active", "suspended"])
      .defaultTo("pending_payment");

    table.timestamp("subscription_start").nullable();
    table.timestamp("subscription_end").nullable();

    table.timestamps(true, true);
  });
};

exports.down = function (knex) {
  return knex.schema.dropTableIfExists("organizations");
};
