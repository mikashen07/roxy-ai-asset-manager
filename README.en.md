# Roxy Library

[简体中文](README.md) · [Build and test](BUILD.md) · [Dependency review](THIRD_PARTY.md) · [Release notes](CHANGELOG.md)

Roxy is a local Windows library for AI creative work. Index images, video, audio, workflows and models across existing folders. Assign one asset to multiple projects without moving it.

**2.1.9 · roxy-ai-asset-manager**  
Local AI asset manager for ComfyUI, LoRA models, workflows, images and videos. Project code is licensed under [GPL-3.0-only](LICENSE). See [scope](NOTICE.md). Binary release is on hold. Runtime files and private data are excluded.

## Using Roxy

- Link folders to index in place. Import copies files. Watch folders, refresh manually or stop a scan. Collect temporary previews before their originals disappear.
- Browse by collection, category, author or project. Use favorites, stacks, optional infinite scrolling and local cover ratings. Cover blur only affects browsing. Details and files remain visible.
- Inspect available PNG generation metadata, follow model references and export embedded workflow JSON. Compare images or save edited image and video copies. Media support varies by codec.
- Search by text or image with local SigLIP 2. Scores rank similar results. CPU inference is supported. Automatic DirectML selection falls back to CPU when ComfyUI is detected.

## Running a lawful distribution

Use Windows 10 or 11 x64 with a writable local directory. Allow about 1.18 GiB for the program plus additional room for indexes, caches and assets. Tested on a 16 GB laptop with RTX 4050. Minimum hardware requirements have not been established.

Verify SHA256 first. Extract the portable ZIP into an empty directory and run Roxy图书馆.exe. The per-user offline installer targets .NET Framework 4.8 and defaults to %LOCALAPPDATA%\Programs\Roxy Library Source RC. Use its shortcuts to keep the installed profile separate. The installer is unsigned and may trigger Windows warnings. No public download is offered here.

Exit before backing up RoxyData and external files. Removing an index leaves originals in place. Moving an original to the Recycle Bin is a separate action. Uninstall retains RoxyData. Check metadata, prompts, paths and screenshots before sharing.

## Optional network requests

Local browsing, indexing, search and editing use local resources. Optional LoRA matching sends the full file SHA256 over HTTPS. This may identify a model. Automatic fallback uses civitai.red, civitai.work and civitai.com in that order. You can select one source. Additional official metadata requests use a model ID. Permitted reference images can come from image.civitai.com or blobs-b2.civitai.com. Requests omit login credentials and do not upload weights or local images. Automatic matching for new LoRAs requires opt-in. Public non-explicit PG-13 references are optional. Local ratings do not change the network policy.

For offline operation, keep automatic matching disabled and skip manual matching. Opening websites or other applications can cause independent connections. Check provider terms and image rights before reuse.
