// Reference figures for the farm tools. They are typical starting points, not recommendations:
// seed packets, soil tests and the local agriculture office know better.
//
// Planting calendar fields (same as the ryanbarnal.com data/planting.json):
//   water: rainfed (needs the rains) · hardy (copes with dry spells) · irrigated (watered; only temperature limits it) · perennial (trees)
//   days: planting to first harvest · min_temp / max_temp: average monthly °C the crop grows in
//   plant / harvest: months used when no place is chosen (northern-hemisphere temperate and tropical mix)
// Field figures, per hectare: seed (kg), plants (when grown from cuttings or transplants), spacing in cm (row × plant),
//   npk: kg of N, P₂O₅ and K₂O for a reasonable crop.
export const CROPS = [
  { crop: 'Maize / Corn', group: 'Grains', water: 'rainfed', days: 115, min_temp: 15, plant: [4, 5], harvest: [8, 9], seed: 20, spacing: [75, 25], npk: [120, 60, 60] },
  { crop: 'Rice (lowland)', group: 'Grains', water: 'rainfed', days: 120, min_temp: 20, plant: [5, 6], harvest: [9, 10], seed: 60, spacing: [20, 20], npk: [100, 40, 40], note: 'Paddy rice needs standing water: plant as the rains set in, or with irrigation.' },
  { crop: 'Wheat', group: 'Grains', water: 'rainfed', days: 130, min_temp: 5, max_temp: 24, plant: [10, 11], harvest: [6, 7], seed: 120, spacing: [20, 2], npk: [120, 60, 40] },
  { crop: 'Sorghum', group: 'Grains', water: 'hardy', days: 110, min_temp: 18, plant: [5, 6], harvest: [9, 10], seed: 10, spacing: [75, 15], npk: [80, 40, 40] },
  { crop: 'Barley', group: 'Grains', water: 'rainfed', days: 100, min_temp: 4, max_temp: 22, plant: [3, 4, 10], harvest: [7, 8], seed: 110, spacing: [20, 2], npk: [80, 40, 40] },
  { crop: 'Soybean', group: 'Legumes', water: 'rainfed', days: 110, min_temp: 18, plant: [5, 6], harvest: [9, 10], seed: 70, spacing: [50, 5], npk: [20, 60, 60] },
  { crop: 'Peanut', group: 'Legumes', water: 'hardy', days: 120, min_temp: 20, plant: [5, 6], harvest: [9, 10], seed: 100, spacing: [50, 15], npk: [20, 50, 40] },
  { crop: 'Beans (common)', group: 'Legumes', water: 'rainfed', days: 85, min_temp: 15, max_temp: 28, plant: [4, 5, 8], harvest: [7, 8, 11], seed: 80, spacing: [50, 10], npk: [20, 60, 40] },
  { crop: 'Mung bean', group: 'Legumes', water: 'hardy', days: 70, min_temp: 20, plant: [5, 6, 8], harvest: [7, 8, 10], seed: 20, spacing: [50, 10], npk: [20, 40, 30] },
  { crop: 'Cassava', group: 'Roots', water: 'hardy', days: 300, min_temp: 20, plant: [4, 5], harvest: [1, 2], plants: 10000, spacing: [100, 100], npk: [80, 40, 80] },
  { crop: 'Potato', group: 'Roots', water: 'irrigated', days: 100, min_temp: 10, max_temp: 22, plant: [3, 4], harvest: [7, 8], seed: 2000, spacing: [75, 30], npk: [150, 100, 150], note: 'Seed is tubers, about 2 t/ha.' },
  { crop: 'Sweet potato', group: 'Roots', water: 'hardy', days: 120, min_temp: 20, plant: [5, 6], harvest: [9, 10], plants: 33000, spacing: [100, 30], npk: [60, 40, 90] },
  { crop: 'Tomato', group: 'Vegetables', water: 'irrigated', days: 90, min_temp: 16, max_temp: 29, plant: [4, 5], harvest: [7, 8], seed: 0.2, spacing: [100, 50], npk: [150, 100, 150] },
  { crop: 'Onion', group: 'Vegetables', water: 'irrigated', days: 120, min_temp: 12, max_temp: 28, plant: [2, 3, 10], harvest: [6, 7], seed: 4, spacing: [20, 10], npk: [120, 60, 80] },
  { crop: 'Cabbage', group: 'Vegetables', water: 'irrigated', days: 85, min_temp: 8, max_temp: 24, plant: [3, 4, 8], harvest: [6, 7, 11], seed: 0.4, spacing: [60, 45], npk: [150, 80, 100] },
  { crop: 'Lettuce', group: 'Vegetables', water: 'irrigated', days: 55, min_temp: 8, max_temp: 23, plant: [3, 4, 8, 9], harvest: [5, 6, 10, 11], seed: 0.8, spacing: [30, 30], npk: [100, 60, 80] },
  { crop: 'Carrot', group: 'Vegetables', water: 'irrigated', days: 80, min_temp: 8, max_temp: 25, plant: [3, 4, 8], harvest: [6, 7, 10], seed: 4, spacing: [30, 5], npk: [80, 60, 120] },
  { crop: 'Pepper / Chili', group: 'Vegetables', water: 'irrigated', days: 100, min_temp: 18, plant: [4, 5], harvest: [7, 8, 9], seed: 0.5, spacing: [75, 45], npk: [150, 80, 120] },
  { crop: 'Eggplant', group: 'Vegetables', water: 'irrigated', days: 100, min_temp: 18, plant: [4, 5], harvest: [7, 8, 9], seed: 0.3, spacing: [100, 60], npk: [120, 80, 100] },
  { crop: 'Okra', group: 'Vegetables', water: 'irrigated', days: 60, min_temp: 20, plant: [5, 6], harvest: [7, 8], seed: 8, spacing: [60, 30], npk: [80, 60, 60] },
  { crop: 'Squash / Pumpkin', group: 'Vegetables', water: 'irrigated', days: 100, min_temp: 16, plant: [5, 6], harvest: [8, 9], seed: 4, spacing: [150, 100], npk: [80, 60, 80] },
  { crop: 'Cucumber', group: 'Vegetables', water: 'irrigated', days: 60, min_temp: 18, plant: [5, 6], harvest: [7, 8], seed: 2.5, spacing: [120, 30], npk: [100, 60, 100] },
  { crop: 'Watermelon', group: 'Vegetables', water: 'irrigated', days: 85, min_temp: 20, plant: [5, 6], harvest: [8, 9], seed: 3, spacing: [200, 100], npk: [80, 60, 100] },
  { crop: 'Leafy greens (pechay, bok choy)', group: 'Vegetables', water: 'irrigated', days: 35, min_temp: 10, max_temp: 28, plant: [3, 4, 5, 8, 9], harvest: [4, 5, 6, 9, 10], seed: 1.5, spacing: [25, 15], npk: [80, 40, 40] },
  { crop: 'Banana', group: 'Trees and plantation', water: 'perennial', min_temp: 18, plant: [5, 6], harvest: [], note: 'First bunches about 12 months after planting, then all year.' },
  { crop: 'Coconut', group: 'Trees and plantation', water: 'perennial', min_temp: 20, plant: [5, 6], harvest: [], note: 'Bears from year 5–7, nuts all year.' },
  { crop: 'Cacao', group: 'Trees and plantation', water: 'perennial', min_temp: 20, plant: [5, 6], harvest: [10, 11, 12, 4, 5] },
  { crop: 'Coffee', group: 'Trees and plantation', water: 'perennial', min_temp: 15, plant: [5, 6], harvest: [10, 11, 12, 1] },
  { crop: 'Mango', group: 'Trees and plantation', water: 'perennial', min_temp: 18, plant: [5, 6], harvest: [4, 5, 6] },
  { crop: 'Citrus', group: 'Trees and plantation', water: 'perennial', min_temp: 13, plant: [3, 4], harvest: [11, 12, 1, 2] },
  { crop: 'Avocado', group: 'Trees and plantation', water: 'perennial', min_temp: 13, plant: [3, 4], harvest: [9, 10, 11] },
  { crop: 'Apple', group: 'Trees and plantation', water: 'perennial', min_temp: 5, plant: [3, 4], harvest: [8, 9, 10] },
];

// Fertilizer products: [name, N, P₂O₅, K₂O] in percent.
export const N_SOURCES = [['Urea', 46, 0, 0], ['Ammonium sulfate', 21, 0, 0], ['Calcium ammonium nitrate (CAN)', 27, 0, 0], ['Ammonium nitrate', 34, 0, 0]];
export const P_SOURCES = [['DAP', 18, 46, 0], ['MAP', 11, 52, 0], ['Triple superphosphate (TSP)', 0, 46, 0], ['Single superphosphate (SSP)', 0, 18, 0]];
export const K_SOURCES = [['Muriate of potash (MOP)', 0, 0, 60], ['Sulfate of potash (SOP)', 0, 0, 50]];

// Days from mating to birth (or setting eggs to hatching), with the usual spread either side.
export const GESTATION = [
  ['Cattle', 283, 7], ['Water buffalo / Carabao', 310, 10], ['Pig', 114, 3], ['Goat', 150, 5], ['Sheep', 147, 5],
  ['Horse', 340, 10], ['Donkey', 365, 14], ['Rabbit', 31, 2], ['Dog', 63, 3],
  ['Chicken eggs', 21, 1], ['Duck eggs', 28, 1], ['Muscovy duck eggs', 35, 1], ['Turkey eggs', 28, 1], ['Quail eggs', 17, 1], ['Goose eggs', 30, 2],
];

// Daily feed as dry matter, in percent of live weight, and typical live weights in kg.
export const ANIMALS = [
  ['Beef cattle', 2.5, 400], ['Dairy cow (milking)', 3.5, 550], ['Water buffalo / Carabao', 2.5, 450], ['Goat', 3.5, 35], ['Sheep', 3, 50],
  ['Pig (grower)', 4, 50], ['Pig (finisher)', 3.3, 90], ['Sow (lactating)', 3, 200], ['Layer hen', 4.5, 1.8], ['Broiler', 7, 1.2], ['Horse', 2, 450],
];
