/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.seed = async function(knex) {
  // Eğer zaten veri varsa, hiçbir şey yapma
  const existingCount = await knex('appointment_process').count('* as cnt').first();
  
  if (existingCount && existingCount.cnt > 0) {
    console.log('✓ Appointment verisi zaten mevcut, eklemeye devam etmiyorum.');
    return;
  }

  // Test verileri ekle
  const today = new Date();
  
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(10, 0, 0, 0);
  
  const tomorrowEnd = new Date(tomorrow);
  tomorrowEnd.setHours(11, 0, 0, 0);

  const inTwoDays = new Date(today);
  inTwoDays.setDate(inTwoDays.getDate() + 2);
  inTwoDays.setHours(14, 0, 0, 0);
  
  const inTwoDaysEnd = new Date(inTwoDays);
  inTwoDaysEnd.setHours(15, 0, 0, 0);

  const inThreeDays = new Date(today);
  inThreeDays.setDate(inThreeDays.getDate() + 3);
  inThreeDays.setHours(15, 30, 0, 0);
  
  const inThreeDaysEnd = new Date(inThreeDays);
  inThreeDaysEnd.setHours(16, 30, 0, 0);

  const appointmentData = [
    {
      off_id: 1,
      user_animal_id: 1,
      start_time: tomorrow,
      end_time: tomorrowEnd,
      status: 0, // pending
      notes: 'Test randevu 1',
      app_type: 0,
      created_at: new Date(),
      updated_at: new Date()
    },
    {
      off_id: 1,
      user_animal_id: 1,
      start_time: inTwoDays,
      end_time: inTwoDaysEnd,
      status: 1, // arrived
      notes: 'Test randevu 2',
      app_type: 1,
      created_at: new Date(),
      updated_at: new Date()
    },
    {
      off_id: 1,
      user_animal_id: 1,
      start_time: inThreeDays,
      end_time: inThreeDaysEnd,
      status: 2, // completed
      notes: 'Test randevu 3',
      app_type: 0,
      created_at: new Date(),
      updated_at: new Date()
    }
  ];

  await knex('appointment_process').insert(appointmentData);
  console.log('✓ Appointment test verisi başarıyla eklendi!');
};
