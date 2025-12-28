import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";

app.registerExtension({
    name: "GenAI.Gallery.Integration",
    async beforeRegisterNodeDef(nodeType, nodeData, app) {
        if (nodeData.name === "SaveToGenAI") {
            const onExecuted = nodeType.prototype.onExecuted;
            nodeType.prototype.onExecuted = function (message) {
                // Check for our custom payload
                if (message && message.genai_previews) {
                    this.genai_images = message.genai_previews;
                    const previews = message.genai_previews;

                    if (!this.preview_imgs) this.preview_imgs = [];

                    // Load images
                    this.preview_imgs = previews.map(item => {
                        const img = new Image();
                        img.src = item.filename;
                        img.onload = () => {
                            // Auto size node to fit image
                            // We append to bottom
                            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                                const ratio = img.naturalWidth / img.naturalHeight;
                                const nodeWidth = this.size[0];
                                const margin = 10;
                                const drawWidth = nodeWidth - (margin * 2);
                                const drawHeight = drawWidth / ratio;

                                // Min height to accommodate inputs + header (approximate)
                                // A safe way is to assume inputs take some space.
                                // We can measure inputs height if we want, but let's just make sure we grow.
                                // Standard header ~30, inputs ~20 each.
                                const headerHeight = 30;
                                const inputsHeight = (this.inputs ? this.inputs.length : 0) * 20;
                                const targetHeight = headerHeight + inputsHeight + drawHeight + (margin * 2);

                                if (this.size[1] < targetHeight) {
                                    this.setSize([nodeWidth, targetHeight]);
                                }
                            }

                            if (this.onResize) this.onResize(this.size);
                            if (this.setDirtyCanvas) this.setDirtyCanvas(true, true);
                        };
                        return img;
                    });
                }

                // Call original if it exists
                if (onExecuted) {
                    onExecuted.apply(this, arguments);
                }
            };

            // Custom drawing implementation
            nodeType.prototype.onDrawBackground = function (ctx) {
                if (this.flags.collapsed) return;

                if (this.preview_imgs && this.preview_imgs.length > 0) {
                    const img = this.preview_imgs[0];
                    if (img.complete && img.naturalWidth > 0) {
                        const ratio = img.naturalWidth / img.naturalHeight;
                        const margin = 10;
                        const w = this.size[0] - margin * 2;
                        const h = w / ratio;

                        // Draw at the bottom of the node
                        const y = this.size[1] - h - margin;

                        ctx.drawImage(img, margin, y, w, h);
                    }
                }
            };
        }
    }
});
