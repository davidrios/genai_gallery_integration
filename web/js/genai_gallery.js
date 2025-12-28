import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";

app.registerExtension({
    name: "GenAI.Gallery.Integration",
    async beforeRegisterNodeDef(nodeType, nodeData, app) {
        if (nodeData.name === "SaveToGenAI") {
            const onExecuted = nodeType.prototype.onExecuted;

            nodeType.prototype.onExecuted = function (message) {
                // 1. Run original logic
                if (onExecuted) {
                    onExecuted.apply(this, arguments);
                }

                // 2. Check for list of previews
                if (message && message.genai_previews && message.genai_previews.length > 0) {

                    // Helper: Load an image URL into a JS Image object
                    const loadImage = (url) => new Promise((resolve, reject) => {
                        const img = new Image();
                        img.onload = () => resolve(img);
                        img.onerror = () => resolve(null); // Resolve null on error to keep moving
                        img.src = url;
                    });

                    // 3. Load all images in parallel
                    const imagePromises = message.genai_previews.map(p => loadImage(p.filename));

                    Promise.all(imagePromises).then(loadedImages => {
                        // Filter out any failed loads (nulls)
                        const validImages = loadedImages.filter(img => img !== null);

                        // 4. Find or Create the Gallery Widget
                        let galleryWidget = this.widgets?.find(w => w.name === "genai_gallery");

                        if (!galleryWidget) {
                            galleryWidget = {
                                name: "genai_gallery",
                                type: "converted-widget",
                                value: validImages,
                                options: { serialized: false },

                                // DRAW: Render the grid
                                draw: function (ctx, node, widgetWidth, y, widgetHeight) {
                                    if (!this.value || this.value.length === 0) return;

                                    const images = this.value;
                                    const cols = 2; // Number of columns
                                    const gap = 10; // Spacing between images

                                    // Calculate dimensions
                                    // Total width available minus the middle gap
                                    const availableWidth = widgetWidth - (gap * (cols - 1));
                                    const cellFormat = availableWidth / cols; // Square cells

                                    // Iterate through images
                                    images.forEach((img, index) => {
                                        // Grid math
                                        const colIndex = index % cols;
                                        const rowIndex = Math.floor(index / cols);

                                        // X position: Margin (10) + Column Offset
                                        const drawX = 10 + (colIndex * (cellFormat + gap));
                                        // Y position: Start Y + Row Offset
                                        const drawY = y + (rowIndex * (cellFormat + gap));

                                        // Aspect Ratio Fit (Contain)
                                        // We fit the image inside the square cell without stretching
                                        const ratio = img.naturalWidth / img.naturalHeight;
                                        let destW = cellFormat;
                                        let destH = cellFormat / ratio;

                                        // If height is too tall, clamp height and reduce width
                                        if (destH > cellFormat) {
                                            destH = cellFormat;
                                            destW = cellFormat * ratio;
                                        }

                                        // Center image in the cell
                                        const centerX = drawX + (cellFormat - destW) / 2;
                                        const centerY = drawY + (cellFormat - destH) / 2;

                                        // Render
                                        ctx.drawImage(img, centerX, centerY, destW, destH);

                                        // Optional: Draw a subtle border around the cell
                                        ctx.strokeStyle = "#333";
                                        ctx.strokeRect(drawX, drawY, cellFormat, cellFormat);
                                    });
                                },

                                // COMPUTE SIZE: Calculate total height based on rows
                                computeSize: function (width) {
                                    if (!this.value || this.value.length === 0) return [width, 0];

                                    const cols = 2;
                                    const gap = 10;
                                    const cellFormat = (width - 20 - (gap * (cols - 1))) / cols;

                                    const rows = Math.ceil(this.value.length / cols);
                                    const totalHeight = rows * (cellFormat + gap);

                                    return [width, totalHeight];
                                }
                            };

                            if (!this.widgets) this.widgets = [];
                            this.widgets.push(galleryWidget);
                        } else {
                            // Update existing widget data
                            galleryWidget.value = validImages;
                        }

                        // 5. Trigger resize and redraw
                        // We must call computeSize on the node to recalc the new height
                        this.setSize(this.computeSize());
                        this.setDirtyCanvas(true, true);
                    });
                }
            };
        }
    }
});