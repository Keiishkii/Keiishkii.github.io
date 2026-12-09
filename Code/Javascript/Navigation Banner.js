document.addEventListener('initialisation', () => NavigationBanner.OnPageLoad(), false);
document.addEventListener("click", (event) => NavigationBanner.OnGlobalMouseDown(event), false);

const NavigationGroups = {
    Home: { action: () => window.location.href = "/Keiishkii.github.io/index.html" },
    AboutMe: [
        {
            label: "My Profile",
            action: () => window.location.href = "/Keiishkii.github.io/Code/HTML/Pages/MyProfile.html"
        },
        {
            label: "My Career",
            children: [
                {
                    label: "Brighton MET College",
                    action: () => window.location.href = "/Keiishkii.github.io/Code/HTML/Pages/PageNotFound.html"
                },
                {
                    label: "INCISIV Ltd",
                    action: () => window.location.href = "/Keiishkii.github.io/Code/HTML/Pages/PageNotFound.html"
                },
                {
                    label: "MINE Cluster",
                    action: () => window.location.href = "/Keiishkii.github.io/Code/HTML/Pages/PageNotFound.html"
                }
            ],
        },
        {
            label: "My Education",
            action: () => window.location.href = "/Keiishkii.github.io/Code/HTML/Pages/PageNotFound.html"
        }
    ],
    Galleries: [
        {
            label: "Concept Art",
            action: () => window.location.href = "/Keiishkii.github.io/Code/HTML/Pages/ConceptArt.html"
        },
        {
            label: "Renders",
            action: () => window.location.href = "/Keiishkii.github.io/Code/HTML/Pages/Renders.html"
        }
    ],
    Learning: [
        {
            label: "C# Programming",
            children: [
                {
                    label: "Variable Types",
                    action: () => window.location.href = "/Keiishkii.github.io/Code/HTML/Pages/PageNotFound.html"
                }
            ],
        },
        {
            label: "Unity",
            children: [
                {
                    label: "Basics",
                    action: () => window.location.href = "/Keiishkii.github.io/Code/HTML/Pages/PageNotFound.html"
                }
            ],
        },
        {
            label: "Blender",
            children: [
                {
                    label: "Rigging",
                    action: () => window.location.href = "/Keiishkii.github.io/Code/HTML/Pages/PageNotFound.html"
                }
            ]
        }
    ],
};

const NavigationBanner =
{
    // Sizes and positions of the title bar and navigation are set in CSS (Variables.css).


    OnPageLoad: function OnPageLoad()
    {
        console.log("OnPageLoad")

        document.querySelectorAll(".navigation_group").forEach(btn =>
        {
            btn.addEventListener("click", e =>
            {
                e.stopPropagation();
                NavigationBanner.OnNavigationGroupPressed(btn.dataset.group, btn);
            });
        });
    },

    OnNavigationGroupPressed: function OnNavigationGroupPressed(navigationGroupKey, buttonElement)
    {
        console.log("Navigation Group Pressed: " + navigationGroupKey);

        const navigationGroup = NavigationGroups[navigationGroupKey];
        const dropdown = document.getElementById("dropdown");

        if (!navigationGroup) {
            console.warn("No menu found for key:", navigationGroupKey);
            return;
        }

        if (!Array.isArray(navigationGroup)) {
            navigationGroup.action();
            return;
        }

        if (!dropdown.classList.contains("open"))
        {
            console.log("Setting Dropdown To Open")
            dropdown.classList.add("open")    // --- Positioning logic ---
        }

        dropdown.innerHTML = "";
        NavigationBanner.BuildNavigationDropdown(navigationGroup, dropdown);

        // Mark the tab whose menu is open
        document.querySelectorAll(".navigation_group").forEach(btn => btn.classList.toggle("is_open", btn === buttonElement));

        // Open below the tab, level with the bottom of the navigation's back layer
        const rect = buttonElement.getBoundingClientRect();
        const bar = document.querySelector(".navigation_banner_content_background").getBoundingClientRect();

        dropdown.style.left = rect.left + "px";
        dropdown.style.top = bar.bottom + "px";

        PageManager.root.style.setProperty('--navigation_dropdown_height', (dropdown.scrollHeight) + "px");
    },

    BuildNavigationDropdown: function BuildNavigation(items, container)
    {
        items.forEach(item => {
            const button = document.createElement("button");
            button.classList.add("dropdown_item");

            const label = document.createElement("span");
            label.classList.add("dropdown_label");
            label.textContent = item.label;
            button.appendChild(label);

            container.appendChild(button);

            // If the item has children, create a nested submenu
            if (item.children && item.children.length > 0) {
                button.classList.add("has-children");

                const submenu = document.createElement("div");
                submenu.classList.add("submenu");
                container.appendChild(submenu);

                // Recursively build children
                NavigationBanner.BuildNavigationDropdown(item.children, submenu);

                // Expand/collapse behaviour
                button.addEventListener("click", e => {
                    e.stopPropagation();
                    const isOpen = submenu.classList.toggle("open");
                    button.classList.toggle("open", isOpen);
                });
            } else if (item.action) {
                // Leaf node → perform action
                button.addEventListener("click", item.action);
            }
        });
    },

    OnGlobalMouseDown : function OnGlobalMouseDown(event)
    {
        const dropdown = document.getElementById("dropdown");

        // If dropdown is not open, ignore
        if (!dropdown.classList.contains("open")) return;

        // If click is inside dropdown, ignore
        if (dropdown.contains(event.target)) return;

        // If click is on a navigation button, ignore
        if (event.target.closest(".navigation_button_class")) return;

        // Close ALL open submenus
        dropdown.querySelectorAll(".open").forEach(el => el.classList.remove("open"));

        // Close main dropdown
        dropdown.classList.remove("open");
        document.querySelectorAll(".navigation_group.is_open").forEach(btn => btn.classList.remove("is_open"));
        console.log("Setting Dropdown To Closed")
        dropdown.dataset.openFor = "";
    }
}
