exports.up = function (knex) {
  return knex.schema.createTable("payments", (table) => {
    table.increments("id").primary();

    table
      .integer("organization_id")
      .unsigned()
      .references("id")
      .inTable("organizations")
      .onDelete("CASCADE");

    table
      .integer("package_id")
      .unsigned()
      .references("id")
      .inTable("packages");

    table.decimal("amount", 10, 2).notNullable();
    table.string("currency").defaultTo("TRY");

    table.string("payment_method"); // credit_card
    table
      .enum("payment_status", ["pending", "success", "failed"])
      .defaultTo("pending");

    table.string("provider");      // iyzico, stripe
    table.string("provider_ref");  // ödeme ref no

    table.timestamp("paid_at");

    table.timestamps(true, true);
  });
};

exports.down = function (knex) {
  return knex.schema.dropTableIfExists("payments");
};
