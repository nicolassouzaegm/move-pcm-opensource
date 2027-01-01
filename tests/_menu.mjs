// Navegação no shell MOVE v2: no celular o menu é uma gaveta; no computador fica sempre à vista.
export async function abrirMenu(page){
 await page.locator('.mv-shell').waitFor();
 if(page.viewportSize().width>720||await page.getByRole('dialog',{name:'Menu'}).isVisible())return;
 await page.getByRole('button',{name:'Abrir menu'}).click(); // espera o estado "fechado" depois de um Esc
 await page.getByRole('dialog',{name:'Menu'}).waitFor();
}
export async function abrirModulo(page,nome){await abrirMenu(page);await page.getByRole('group',{name:'Módulos'}).getByRole('button',{name:nome,exact:true}).click()}
/** Abre o grupo, se estiver fechado. */
export async function abrirGrupo(page,grupo){const b=page.getByRole('navigation',{name:/^Menu /}).locator('button[aria-expanded]').filter({hasText:grupo});if(await b.getAttribute('aria-expanded')==='false')await b.click()}
export async function abrirTela(page,nome,grupo){await abrirMenu(page);if(grupo)await abrirGrupo(page,grupo);await page.getByRole('navigation',{name:/^Menu /}).getByRole('button',{name:nome,exact:typeof nome==='string'}).click()}
