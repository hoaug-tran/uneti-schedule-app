((preferences) => {
  for (const [key, value] of Object.entries(preferences ?? {}))
    if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
})
