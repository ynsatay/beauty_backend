exports.up = function (knex) {
  return knex.schema.createTable("users", (table) => {
    table.increments("id").primary();

    table
      .integer("organization_id")
      .unsigned()
      .references("id")
      .inTable("organizations")
      .onDelete("CASCADE");

    table.string("name").notNullable();
    table.string("email").notNullable().unique();
    table.string("password_hash").notNullable();

    table
      .enum("role", ["owner", "staff"])
      .defaultTo("owner");

    table.boolean("is_active").defaultTo(true);

    table.timestamps(true, true);
  });
};

exports.down = function (knex) {
  return knex.schema.dropTableIfExists("users");
};
