// Configuración común de los tests (jest). AsyncStorage es un módulo nativo:
// en los tests se usa su mock oficial (memoria), para que se puedan importar
// las fuentes de datos que guardan cosas en el móvil.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
