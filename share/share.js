// Shows a recipe or shopping list that is packed into the link after "#".
// The format is written by ShareLinkCodec.swift in the iOS app; the two must match.
// The part after "#" never leaves the browser.
//
// Anyone can make one of these links, so all text is added with textContent, never as HTML.
(function () {
  const SCHEMA = 1;
  const MAX_ENCODED_CHARACTERS = 1400000;
  const MAX_DECOMPRESSED_BYTES = 5000000;
  const MAX_LINES = 1000;

  const headline = document.getElementById("headline");
  const message = document.getElementById("message");
  const content = document.getElementById("content");
  const openButton = document.getElementById("open");
  const isCartPage = document.body.dataset.kind === "c";
  const noun = isCartPage ? "shopping list" : "recipe";

  show();
  window.addEventListener("hashchange", () => window.location.reload());

  async function show() {
    const data = window.location.hash.slice(1);
    if (!data) {
      fail("This link has nothing to show. Ask the sender to share it again.");
      return;
    }

    openButton.href = "kitchenclips://share#" + data;
    openButton.hidden = false;

    if (typeof DecompressionStream === "undefined") {
      message.textContent = `This browser can't preview the ${noun}. Open it in KitchenClips.`;
      return;
    }

    try {
      const shared = await unpack(data);
      if (shared.s > SCHEMA) {
        message.textContent = `Update KitchenClips to open this ${noun}.`;
        return;
      }
      if (shared.k === "r" && shared.r) {
        showRecipe(shared.r);
      } else if (shared.k === "c" && shared.c) {
        showCart(shared.c);
      } else {
        throw new Error("Unknown content");
      }
    } catch (_) {
      openButton.hidden = true;
      content.hidden = true;
      fail("This share link is incomplete or damaged. Ask the sender to share it again.");
    }
  }

  async function unpack(data) {
    if (data.length > MAX_ENCODED_CHARACTERS) throw new Error("Too large");
    const binary = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const reader = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"))
      .getReader();

    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_DECOMPRESSED_BYTES) throw new Error("Too large");
      chunks.push(value);
    }
    return JSON.parse(await new Blob(chunks).text());
  }

  function showRecipe(recipe) {
    headline.textContent = text(recipe.n) || "Shared recipe";
    message.textContent = [
      recipe.sv && `Servings: ${text(recipe.sv)}`,
      recipe.pt && `Prep: ${duration(recipe.pt)}`,
      recipe.ct && `Cook: ${duration(recipe.ct)}`,
      recipe.tt && `Total: ${duration(recipe.tt)}`
    ]
      .filter(Boolean)
      .join(" · ");

    addList("Ingredients", "ul", recipe.i);
    addList("Steps", "ol", recipe.st);
    addSource(recipe.u);
    content.hidden = content.childElementCount === 0;
  }

  function showCart(cart) {
    const items = Array.isArray(cart.it) ? cart.it : [];
    headline.textContent = text(cart.t) || "Shared shopping list";
    message.textContent = `${items.length} item${items.length === 1 ? "" : "s"}`;
    addList(
      "Items",
      "ul",
      items.map((item) => item.x),
      items.map((item) => item.d === true)
    );
    content.hidden = content.childElementCount === 0;
  }

  function addList(title, tag, lines, done = []) {
    if (!Array.isArray(lines) || lines.length === 0) return;
    const list = document.createElement(tag);
    lines.slice(0, MAX_LINES).forEach((line, index) => {
      const item = element("li", text(line));
      if (done[index]) item.className = "kc-done";
      list.append(item);
    });
    content.append(element("h2", title), list);
  }

  function addSource(value) {
    let url;
    try {
      url = new URL(value);
    } catch (_) {
      return;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return;

    const link = element("a", url.hostname);
    link.href = url.href;
    link.rel = "noopener noreferrer nofollow";
    const paragraph = element("p", "Source: ");
    paragraph.append(link);
    content.append(paragraph);
  }

  // Times are saved as "PT1H30M". Anything else is shown as written.
  function duration(value) {
    const match = /^PT(?:(\d+)H)?(?:(\d+)M)?$/i.exec(text(value));
    if (!match || !(match[1] || match[2])) return text(value);
    return [match[1] && `${match[1]} hr`, match[2] && `${match[2]} min`].filter(Boolean).join(" ");
  }

  function element(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }

  function text(value) {
    return typeof value === "string" ? value : "";
  }

  function fail(reason) {
    headline.textContent = "Can't show this " + noun;
    message.textContent = reason;
  }
})();
