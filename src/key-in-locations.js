// Newest spelling wins when the ledger contains several variants of one place.
export function suggestLocations(values, input) {
  const query = input.trim().toLowerCase();
  if (!query) return [];
  const seen = new Set();
  const groups = [[], [], []];
  for (const value of values) {
    const place = String(value ?? "").trim();
    const key = place.toLowerCase();
    if (!key.includes(query) || seen.has(key)) continue;
    seen.add(key);
    groups[key === query ? 0 : key.startsWith(query) ? 1 : 2].push(place);
  }
  return groups.flat().slice(0, 8);
}

export function bindLocationSuggestions(input, list, status, load) {
  let timer;
  let active = -1;
  let version = 0;
  function close() {
    clearTimeout(timer);
    version++;
    active = -1;
    list.hidden = true;
    list.replaceChildren();
    status.textContent = "";
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function choose(option) {
    input.value = option.textContent;
    input.focus();
    close();
  }
  function search(event) {
    close();
    const query = input.value.trim();
    if (!query || event.isComposing) return;
    const current = version;
    timer = setTimeout(async () => {
      if (!input.isConnected) return;
      status.textContent = "正在查找已有位置…";
      try {
        const values = await load();
        if (version !== current || !input.isConnected) return;
        const matches = suggestLocations(values, query);
        status.textContent = "";
        if (!matches.length) return;
        matches.forEach((place, index) => {
          const option = document.createElement("li");
          option.id = "place-" + index;
          option.setAttribute("role", "option");
          option.textContent = place;
          option.addEventListener("click", () => choose(option));
          list.append(option);
        });
        list.hidden = false;
        list.scrollTop = 0;
        input.setAttribute("aria-expanded", "true");
      } catch {
        if (version === current) status.textContent = "暂时无法读取已有位置，可直接填写。";
      }
    }, 180);
  }
  input.addEventListener("input", search);
  input.addEventListener("compositionend", search);
  input.addEventListener("focus", search);
  list.addEventListener("mousedown", (event) => event.preventDefault());
  input.addEventListener("blur", () => {
    // Keep the target in place through a tap on an option or the save button.
    setTimeout(() => { if (document.activeElement !== input) close(); }, 180);
  });
  input.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") { close(); return; }
    if (list.hidden) return;
    if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      choose(list.children[active]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const count = list.children.length;
      if (active >= 0) list.children[active].setAttribute("aria-selected", "false");
      active = event.key === "ArrowDown" ? (active + 1) % count : (active <= 0 ? count - 1 : active - 1);
      const option = list.children[active];
      option.setAttribute("aria-selected", "true");
      input.setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({ block: "nearest" });
    }
  });
}
