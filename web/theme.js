document.documentElement.dataset.theme=(()=>{try{return localStorage.getItem('tape:look')}catch{}})()||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')
