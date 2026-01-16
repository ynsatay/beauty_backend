exports.up = function (knex) {
  return knex.schema.createTable("packages", (table) => {
    table.increments("id").primary();

    table.string("name").notNullable();
    table.decimal("price", 10, 2).notNullable();
    table.string("billing_period").defaultTo("monthly");
    table.integer("max_staff"); // null = sınırsız
    table.json("features");

    table.boolean("is_active").defaultTo(true);

    table.timestamps(true, true);
  });
};

exports.down = function (knex) {
  return knex.schema.dropTableIfExists("packages");
};