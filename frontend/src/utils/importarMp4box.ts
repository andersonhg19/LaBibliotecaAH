/*
 * 0.7.4: el import() de mp4box, solo. Metro lo convierte en un trozo de JS aparte (no va en el de arranque).
 * Vive en su propio archivo porque Jest no ejecuta import() sin --experimental-vm-modules: jest.setup.js lo
 * sustituye por un require (y así un jest.mock('mp4box') de una prueba sigue valiendo).
 */
export const importarMp4box = () => import('mp4box')
