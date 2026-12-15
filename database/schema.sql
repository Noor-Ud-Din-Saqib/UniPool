CREATE DATABASE IF NOT EXISTS unipool;
USE unipool;
CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  phone VARCHAR(30) NOT NULL,
  university VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS rides (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  driver_id BIGINT UNSIGNED NULL,
  driver_name VARCHAR(120) NOT NULL,
  driver_phone VARCHAR(120) NOT NULL,
  start_location VARCHAR(120) NOT NULL,
  destination VARCHAR(120) NOT NULL,
  travel_date DATE NOT NULL,
  departure_time TIME NOT NULL,
  available_seats TINYINT UNSIGNED NOT NULL,
  total_seats TINYINT UNSIGNED NOT NULL,
  price_per_seat DECIMAL(10,2) NOT NULL,
  vehicle_details VARCHAR(120) NOT NULL,
  description TEXT NULL,
  status ENUM('active','cancelled','completed') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_driver FOREIGN KEY (driver_id) REFERENCES users(id),
  CONSTRAINT chk_seats CHECK (total_seats BETWEEN 1 AND 8 AND available_seats <= total_seats),
  CONSTRAINT chk_price CHECK (price_per_seat >= 0),
  INDEX idx_ride_search (travel_date, status, start_location, destination),
  INDEX idx_driver_id (driver_id)
);
CREATE TABLE IF NOT EXISTS bookings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ride_id BIGINT UNSIGNED NOT NULL,
  passenger_id BIGINT UNSIGNED NULL,
  passenger_name VARCHAR(120) NOT NULL,
  passenger_phone VARCHAR(120) NOT NULL,
  seats_requested TINYINT UNSIGNED NOT NULL,
  message VARCHAR(500) NULL,
  status ENUM('confirmed','pending','accepted','rejected','cancelled') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_booking_ride FOREIGN KEY (ride_id) REFERENCES rides(id),
  CONSTRAINT fk_passenger FOREIGN KEY (passenger_id) REFERENCES users(id),
  CONSTRAINT chk_booking_seats CHECK (seats_requested BETWEEN 1 AND 8),
  INDEX idx_booking_ride (ride_id),
  INDEX idx_passenger_id (passenger_id),
  INDEX idx_booking_passenger_ride (passenger_id, ride_id, status)
);
