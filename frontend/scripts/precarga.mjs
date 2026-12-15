// 0.7.2 (QA web, rendimiento): la lista de los trozos de JS que el index.html no nombra.
//
// Las pantallas que casi nunca se abren (admin, hojas de cálculo, estadísticas) van en su propio trozo y se bajan
// al abrirlas. Para que también se abran SIN CONEXIÓN, el service worker los guarda al instalarse: esta lista se
// escribe DESPUÉS de `expo export` (Dockerfile) en dist/precarga-app.json y sw.js la lee al instalar.
//
//   node scripts/precarga.mjs dist
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const CARPETA_JS = path.join('_expo', 'static', 'js', 'web')

/** Las rutas (`/_expo/static/js/web/x.js`) de los trozos de JS de la web exportada en `dist`. */
export function trozosDe(dist) {
  const dir = path.join(dist, CARPETA_JS)
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.js'))
    .sort()
    .map((f) => `/${CARPETA_JS.split(path.sep).join('/')}/${f}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Solo carpetas dentro del proyecto (la del export): nada de rutas que salgan de él.
  const dist = path.resolve(process.argv[2] || 'dist')
  if (path.relative(process.cwd(), dist).startsWith('..')) {
    console.error(`precarga: ${dist} está fuera del proyecto`)
    process.exit(1)
  }
  const trozos = trozosDe(dist)
  if (!trozos.length) {
    console.error(`precarga: no hay JS en ${path.join(dist, CARPETA_JS)}`)
    process.exit(1)
  }
  fs.writeFileSync(path.join(dist, 'precarga-app.json'), JSON.stringify(trozos))
  console.log(`precarga: ${trozos.length} trozos de JS en ${dist}/precarga-app.json`)
}
