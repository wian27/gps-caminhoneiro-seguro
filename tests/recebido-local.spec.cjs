const {test,expect}=require('@playwright/test');
test('Compartilhar localização preserva origem, ignora câmera e preenche destino',async({page})=>{
 await page.goto('/');
 await page.waitForFunction(()=>typeof map!=='undefined' && !!map);
 const previous=await page.locator('#originInput').inputValue();
 await page.locator('#menuButton').click();
 let prompts=0;
 page.on('dialog',async d=>{prompts++; if(d.type()==='prompt') await d.accept('https://www.google.com/maps/place/A/@-19,-50,15z/data=!3d-12.1!4d-55.2');else await d.accept()});
 await page.getByRole('button',{name:'Importar localização do Maps'}).click();
 await expect(page.locator('#destinationInput')).toHaveValue('-12.1, -55.2');
 await expect(page.locator('#originInput')).toHaveValue(previous);
 expect(await page.evaluate(()=>selectedRoutePointCoordinates.get('destinationInput'))).toEqual([-12.1,-55.2]);
 expect(prompts).toBe(2);
 await expect(page.locator('.route-destination-pin').first()).toBeVisible();
});
