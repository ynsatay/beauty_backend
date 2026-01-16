/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = function(knex) {
  return knex.schema.createTable('appointment_process', table => {
    table.increments('id').primary();
    table.integer('off_id').notNullable(); // Office ID
    table.integer('user_animal_id').notNullable(); // Reference to users_animals table
    table.dateTime('start_time').notNullable();
    table.dateTime('end_time').notNullable();
    table.integer('status').notNullable().defaultTo(0); // 0: pending, 1: arrived, 2: completed, 3: cancelled
    table.text('notes').nullable();
    table.integer('app_type').notNullable().defaultTo(0); // Appointment type
    table.timestamps(true, true);
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = function(knex) {
  return knex.schema.dropTableIfExists('appointment_process');
};
