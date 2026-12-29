// Opens changelog screenshots in a full-size view. Without JavaScript the links open the image itself.
(() => {
  const shots = document.querySelectorAll(".release-shots a");
  if (!shots.length) return;

  const dialog = document.createElement("dialog");
  dialog.className = "shot-zoom";
  dialog.innerHTML = '<form method="dialog"><button><img alt="" /></button></form>';
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.body.append(dialog);
  const image = dialog.querySelector("img");

  shots.forEach((link) =>
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      image.src = link.href;
      image.alt = link.querySelector("img").alt;
      dialog.showModal();
    })
  );
})();
