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

        if (nodeData.name === "LoadFromGenAI") {
            const onNodeCreated = nodeType.prototype.onNodeCreated;
            nodeType.prototype.onNodeCreated = function () {
                if (onNodeCreated) onNodeCreated.apply(this, arguments);

                const node = this;
                const getWidget = (name) => node.widgets.find(w => w.name === name);

                // State
                this.currentPage = 1;
                this.totalPages = 1;

                // Sync Function
                const updateSelection = (path) => {
                    const targetWidget = node.widgets.find(w => w.name === "selected_image");
                    if (targetWidget) targetWidget.value = path;

                    const gallery = node.widgets.find(w => w.name === "results_gallery");
                    if (gallery && gallery.value) gallery.value.selected = path;

                    const combo = node.widgets.find(w => w.name === "Select Image");
                    if (combo && combo.value !== path) combo.value = path;

                    app.graph.setDirtyCanvas(true, true);
                };

                const performSearch = (page) => {
                    const serverAddrWidget = getWidget("server_address");
                    const queryWidget = getWidget("search_query");
                    const pageWidget = getWidget("page_info");

                    if (!serverAddrWidget) return;

                    const serverAddr = serverAddrWidget.value;
                    const query = queryWidget ? queryWidget.value : "";
                    const baseAddr = serverAddr.replace(/\/$/, "");

                    const limit = 12;
                    const apiUrl = `${baseAddr}/api/search?q=${encodeURIComponent(query)}&page=${page}&limit=${limit}&sort=desc`;

                    if (pageWidget) pageWidget.value = `Loading...`;
                    app.graph.setDirtyCanvas(true, true);

                    fetch(apiUrl)
                        .then(res => res.json())
                        .then(data => {
                            if (data && data.items) {
                                node.currentPage = data.page;
                                node.totalPages = data.pages;
                                if (pageWidget) pageWidget.value = `Page ${node.currentPage} / ${node.totalPages}`;
                                updateGalleryWidget(node, data.items, baseAddr);
                            }
                        })
                        .catch(err => {
                            console.error("GenAI Gallery Search Error:", err);
                            if (pageWidget) pageWidget.value = "Error";
                            app.graph.setDirtyCanvas(true, true);
                        });
                };

                this.addWidget("button", "Search", null, () => {
                    this.currentPage = 1;
                    performSearch(1);
                });

                this.addWidget("text", "page_info", "Ready", () => { }, { serialized: false });

                this.addWidget("button", "Prev Page", null, () => {
                    if (this.currentPage > 1) performSearch(this.currentPage - 1);
                });

                this.addWidget("button", "Next Page", null, () => {
                    if (this.currentPage < this.totalPages) performSearch(this.currentPage + 1);
                });

                // FALLBACK: Combo Widget for V2
                this.addWidget("combo", "Select Image", "", (value) => {
                    updateSelection(value);
                }, { values: [] });
            };

            function updateGalleryWidget(node, imagesData, baseAddr) {
                // Update Combo values
                const combo = node.widgets.find(w => w.name === "Select Image");
                if (combo) {
                    combo.options.values = imagesData.map(d => d.path);
                    if (combo.value && !combo.options.values.includes(combo.value)) {
                        combo.value = "";
                    }
                }

                const loadImage = (path) => new Promise((resolve) => {
                    const url = `${baseAddr}/images/${path}`;
                    const img = new Image();
                    img.onload = () => resolve({ img, path });
                    img.onerror = () => resolve(null);
                    img.src = url;
                });

                Promise.all(imagesData.map(d => loadImage(d.path))).then(loaded => {
                    const validItems = loaded.filter(x => x !== null);

                    let galleryWidget = node.widgets.find(w => w.name === "results_gallery");

                    if (!galleryWidget) {
                        galleryWidget = {
                            name: "results_gallery",
                            type: "genai_selector",
                            value: { items: validItems, selected: null },
                            options: { serialized: false },

                            draw: function (ctx, node, widgetWidth, y, widgetHeight) {
                                this.last_y = y;
                                if (!this.value || !this.value.items || this.value.items.length === 0) return;

                                const items = this.value.items;
                                const cols = 3;
                                const gap = 5;
                                const width = widgetWidth - 20;
                                const cellFormat = (width - ((cols - 1) * gap)) / cols;

                                items.forEach((item, index) => {
                                    const col = index % cols;
                                    const row = Math.floor(index / cols);

                                    const drawX = 10 + (col * (cellFormat + gap));
                                    const drawY = y + (row * (cellFormat + gap));

                                    if (this.value.selected === item.path) {
                                        ctx.lineWidth = 3;
                                        ctx.strokeStyle = "#4CAF50";
                                        ctx.strokeRect(drawX - 2, drawY - 2, cellFormat + 4, cellFormat + 4);
                                    }

                                    const img = item.img;
                                    if (img) {
                                        const ratio = img.naturalWidth / img.naturalHeight;
                                        let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
                                        if (ratio > 1) { sw = sh; sx = (img.naturalWidth - sw) / 2; }
                                        else { sh = sw; sy = (img.naturalHeight - sh) / 2; }
                                        ctx.drawImage(img, sx, sy, sw, sh, drawX, drawY, cellFormat, cellFormat);
                                    }
                                });

                                const rows = Math.ceil(items.length / cols);
                                this.last_h = rows * (cellFormat + gap);
                            },

                            computeSize: function (width) {
                                if (!this.value || !this.value.items) return [width, 0];
                                const items = this.value.items;
                                const cols = 3;
                                const gap = 5;
                                const cellFormat = (width - 20 - ((cols - 1) * gap)) / cols;
                                const rows = Math.ceil(items.length / cols);
                                return [width, rows * (cellFormat + gap)];
                            }
                        };
                        node.widgets.push(galleryWidget);
                    } else {
                        galleryWidget.value.items = validItems;
                    }

                    // Sync Combo selection to gallery if needed
                    if (combo && combo.value) {
                        galleryWidget.value.selected = combo.value;
                    }

                    node.setSize(node.computeSize());
                    app.graph.setDirtyCanvas(true, true);
                });
            }

            const onMouseDown = nodeType.prototype.onMouseDown;
            nodeType.prototype.onMouseDown = function (event, pos, graphCanvas) {
                const widget = this.widgets?.find(w => w.name === "results_gallery");
                if (widget && widget.value && widget.value.items && widget.last_y) {
                    const x = pos[0];
                    const y = pos[1];

                    if (y >= widget.last_y && y <= widget.last_y + widget.last_h) {
                        const cols = 3;
                        const gap = 5;
                        const width = this.size[0] - 20;
                        const cellFormat = (width - ((cols - 1) * gap)) / cols;

                        const relX = x - 10;
                        const relY = y - widget.last_y;

                        const col = Math.floor(relX / (cellFormat + gap));
                        const row = Math.floor(relY / (cellFormat + gap));

                        if (col >= 0 && col < cols && row >= 0) {
                            const index = row * cols + col;
                            if (index < widget.value.items.length) {
                                const selectedItem = widget.value.items[index];

                                // Update Logic
                                widget.value.selected = selectedItem.path;

                                const targetWidget = this.widgets.find(w => w.name === "selected_image");
                                if (targetWidget) targetWidget.value = selectedItem.path;

                                const combo = this.widgets.find(w => w.name === "Select Image");
                                if (combo) combo.value = selectedItem.path;

                                app.graph.setDirtyCanvas(true, true); // Force V2 Update
                                return true;
                            }
                        }
                    }
                }
                if (onMouseDown) return onMouseDown.apply(this, arguments);
            }
        }
    }
});