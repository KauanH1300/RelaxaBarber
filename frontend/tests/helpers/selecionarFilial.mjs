/** Exercita o seletor real, sem alterar diretamente o contexto ou a preferência. */
export async function selecionarFilial(evaluate, id) {
  await evaluate(`{const b=document.querySelector('.sidebar-filial-gatilho');if(b.getAttribute('aria-expanded')!=='true')b.click();}`);
  const limite=Date.now()+10000;
  while(!await evaluate(`!!document.querySelector('[data-filial-id="${id}"]')`)) {
    if(Date.now()>limite)throw new Error('Unidade não disponível no seletor: '+id);
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  await evaluate(`document.querySelector('[data-filial-id="${id}"]').click()`);
}
