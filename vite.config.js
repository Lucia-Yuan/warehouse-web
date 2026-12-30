import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  base: "./",
  build: { rollupOptions: { input: {
    main: resolve(import.meta.dirname, "index.html"),
    connect: resolve(import.meta.dirname, "connect.html"),
    keyIn: resolve(import.meta.dirname, "key-in.html"),
    homeV2: resolve(import.meta.dirname, "home-v2.html"),
    keyInV2: resolve(import.meta.dirname, "key-in-v2.html"),
    homeV3: resolve(import.meta.dirname, "home-v3.html"),
    keyInV3: resolve(import.meta.dirname, "key-in-v3.html"),
    homeV4: resolve(import.meta.dirname, "home-v4.html"),
    keyInV4: resolve(import.meta.dirname, "key-in-v4.html"),
    homeV5: resolve(import.meta.dirname, "home-v5.html"),
    keyInV5: resolve(import.meta.dirname, "key-in-v5.html"),
    homeV6: resolve(import.meta.dirname, "home-v6.html"),
    keyInV6: resolve(import.meta.dirname, "key-in-v6.html"),
  } } },
});
