document.addEventListener('DOMContentLoaded', () => {
  const resultsList = document.getElementById('resultsList');
  const modal = document.createElement('dialog');

        modal.id = 'updateModal';
        modal.innerHTML = `
        <form id="updateForm" method="dialog" class="modal-content">
            <h3 id="modalTitle"></h3>
            <div id="maintenanceItems">
                <div class="maintenance-row">
                    <label>Maintenance item:</label>
                    <input type="text" id="maintenanceType" name="maintenanceType" list="maintenanceOptions" placeholder="Select or type a maintenance item" required />
                    <datalist id="maintenanceOptions">
                        <option value="Air Filter Change">
                        <option value="Battery Replacement">
                        <option value="Belt Replacement">
                        <option value="Brake Pad Replacement">
                        <option value="Bulb Replacement">
                        <option value="Engine Coolant Flush">
                        <option value="Full-Service Inspection">
                        <option value="Fuel Filter Change">
                        <option value="Hose Replacement">
                        <option value="Major Service (30k / 60k / 90k)">
                        <option value="Oil & Filter Change">
                        <option value="Tire Alignment">
                        <option value="Tire Repair / Replacement">
                        <option value="Tire Rotation / Balance">
                        <option value="Transmission Fluid Change">
                        <option value="Windshield Wiper Replacement">
                    </datalist>
                    <label>Cost ($):</label>
                    <input type="number" id="maintenanceCost" name="maintenanceCost" class="cost-input" placeholder="0.00" min="0" step="0.01" required />
                </div>
            </div>
            <div id="discountItems"></div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
                <div style="display:flex; gap:8px;">
                    <button type="button" id="addItemBtn">+ Add Another Item</button>
                    <button type="button" id="addDiscountBtn">+ Discount</button>
                </div>
                <div class="modal-total">
                    <label>Total Cost:</label>
                    <span id="totalCost">$0.00</span>
                </div>
            </div>
            <div style="margin-top:8px;">
                <label>Logged by:</label>
                <input type="text" id="loggedBy" name="loggedBy" placeholder="Your name" />
            </div>
            <div style="margin-top:8px;">
                <label>Mileage at service:</label>
                <input type="number" id="entryMileage" name="entryMileage" min="0" step="1" placeholder="Odometer reading" required />
            </div>
            <div style="margin-top:8px;">
                <label>Date:</label>
                <input type="date" id="entryDate" name="entryDate" />
            </div>
            <div class="modal-buttons">
                <button type="submit">Submit</button>
                <button type="button" id="cancelModalBtn">Cancel</button>
            </div>
        </form>`;
        document.body.appendChild(modal);

        if (typeof modal.showModal !== 'function') {
          console.error('HTMLDialogElement not supported in this browser.');
        }

        const cancelBtn = modal.querySelector('#cancelModalBtn');
        if (!cancelBtn) {
          console.error('Modal failed to render: #cancelModalBtn not found');
        } else {
          cancelBtn.addEventListener('click', () => modal.close());
        }

        const updateTotal = () => {
          const itemsTotal = Array.from(modal.querySelectorAll('.cost-input'))
            .reduce((sum, input) => sum + (parseFloat(input.value) || 0), 0);
          const discountTotal = Array.from(modal.querySelectorAll('.discount-input'))
            .reduce((sum, input) => sum + (parseFloat(input.value) || 0), 0);
          const total = Math.max(0, itemsTotal - discountTotal);
          const totalEl = modal.querySelector('#totalCost');
          if (totalEl) totalEl.textContent = `$${total.toFixed(2)}`;
        };

        modal.querySelector('#updateForm').addEventListener('input', updateTotal);

        const notification = document.createElement('div');
        notification.textContent = 'Maintenance list updated';
        notification.className = 'maintenance-notification';
        notification.style.cssText = 'display:none; position:fixed; bottom:24px; right:24px; background:#2e7d32; color:#fff; padding:10px 18px; border-radius:6px; font-weight:500; z-index:9999;';
        document.body.appendChild(notification);

        modal.querySelector('#updateForm').addEventListener('submit', () => {
          const items = Array.from(modal.querySelectorAll('.maintenance-row')).map(row => ({
            type: (row.querySelector('input[type="text"]') || {}).value || '',
            cost: parseFloat((row.querySelector('.cost-input') || {}).value) || 0
          })).filter(item => item.type);

          const entry = {
            make: modal.dataset.entryMake,
            model: modal.dataset.entryModel,
            year: modal.dataset.entryYear,
            plate: modal.dataset.entryPlate,
            imageUrl: modal.dataset.entryImage,
            loggedBy: (modal.querySelector('#loggedBy') || {}).value?.trim() || '',
            mileage: parseInt(modal.querySelector('#entryMileage')?.value, 10) || null,
            items,
            total: (modal.querySelector('#totalCost') || {}).textContent || '$0.00',
            date: (() => { const v = modal.querySelector('#entryDate')?.value; return v ? new Date(v + 'T00:00:00').toLocaleDateString() : new Date().toLocaleDateString(); })()
          };

          fetch('/api/log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(entry)
          }).then(() => setTimeout(() => location.reload(), 1200));

          notification.style.display = 'block';
          setTimeout(() => { notification.style.display = 'none'; }, 3000);
        });

        const addItemBtn = modal.querySelector('#addItemBtn');
        if (!addItemBtn) {
          console.error('Modal failed to render: #addItemBtn not found');
        } else {
          addItemBtn.addEventListener('click', () => {
            const items = modal.querySelector('#maintenanceItems');
            const firstRow = items.querySelector('.maintenance-row');
            const newRow = firstRow.cloneNode(true);
            newRow.querySelectorAll('input').forEach(input => {
              input.value = '';
              input.removeAttribute('id');
              input.removeAttribute('required');
            });
            const clonedDatalist = newRow.querySelector('datalist');
            if (clonedDatalist) clonedDatalist.remove();
            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.textContent = '✕';
            removeBtn.className = 'remove-item-btn';
            removeBtn.addEventListener('click', () => { newRow.remove(); updateTotal(); });
            newRow.appendChild(removeBtn);
            items.appendChild(newRow);
          });
        }

        modal.querySelector('#addDiscountBtn').addEventListener('click', () => {
          const container = modal.querySelector('#discountItems');
          const row = document.createElement('div');
          row.className = 'discount-row';
          row.innerHTML = `<label>Discount ($):</label><input type="number" class="discount-input" placeholder="0.00" min="0" step="0.01" />`;
          const removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.textContent = '✕';
          removeBtn.className = 'remove-item-btn';
          removeBtn.addEventListener('click', () => { row.remove(); updateTotal(); });
          row.appendChild(removeBtn);
          container.appendChild(row);
        });

  let carData = { make: []};

  // Vehicles come from the database (seeded once from vehicles.json).
  fetch('/api/vehicles?status=0')
    .then(response => response.json())
    .then(rows => {
      const byMake = new Map();
      rows.forEach(v => {
        if (!byMake.has(v.make)) byMake.set(v.make, []);
        byMake.get(v.make).push({ name: v.model, year: v.year, imageUrl: v.image_url, plate: v.plate, mileage: v.current_mileage });
      });
      carData.make = [...byMake.entries()].map(([make, models]) => ({ make, models }));
      displayVehicles();
      // Deep link from the fleet page: log.html?plate=XXX opens the modal for that vehicle.
      const plate = new URLSearchParams(location.search).get('plate');
      if (plate) {
        const btn = resultsList.querySelector(`.update-button[data-plate="${CSS.escape(plate)}"]`);
        if (btn) btn.click();
      }
    })
    .catch(error => console.error('Error fetching vehicle data:', error));

    const displayVehicles = (data = carData.make) => {
        // inserted data parameter with default value of carData.make so we can call displayVehicles with filtered data without affecting the original dataset
        try {
            if (!data.length) {
                resultsList.innerHTML = '<li class="error">No vehicle data available.</li>';
                return;
            }


            resultsList.innerHTML = ''; // Clear previous results before displaying new ones
            data.forEach(makeEntry => {
                
                // replace carData.make.forEach with data.forEach to use the filtered data instead of the full dataset
                // render each model for the make, including the image and license plate
                // Each model is rendered as a list item with the image, make/model/year text, and an update button.
                makeEntry.models.forEach(model => {
                    resultsList.insertAdjacentHTML('beforeend', `
                    <li class="vehicle-item">
                        <img src="${model.imageUrl}" class="vehicle-image" />
                        <p>${makeEntry.make} ${model.name} (${model.year}) - License Plate # ${model.plate}</p>
                         <button class="update-button" data-make="${makeEntry.make}" data-model="${model.name}" data-year="${model.year}" data-plate="${model.plate}" data-image="${model.imageUrl}" data-mileage="${model.mileage ?? ''}">Update</button>
                    </li>`);
                });
            });
        } catch (error) {
            console.error('Error displaying vehicles:', error);
            resultsList.innerHTML = '<li class="error">An error occurred while displaying vehicles.</li>';
        }
    };    

    document.getElementById('maintenanceMessage').addEventListener('input', (e) => {
        const query = e.target.value.trim().toLowerCase();
        if (!query) {
            displayVehicles();
            return;
        }
        const filteredMakes = carData.make.reduce((acc, makeEntry) => {
            if (makeEntry.make.toLowerCase().includes(query)) {
                acc.push(makeEntry);
            } else {
                const models = makeEntry.models.filter(model =>
                    model.name.toLowerCase().includes(query) ||
                    model.year.toString().includes(query) ||
                    model.plate.toLowerCase().includes(query)
                );
                if (models.length) acc.push({ ...makeEntry, models });
            }
            return acc;
        }, []);
        displayVehicles(filteredMakes);
    });

    resultsList.addEventListener('click', (e) => {
        if (!e.target.classList.contains('update-button')) return;
        const { make, model, year, plate, image, mileage } = e.target.dataset;
        const mileageInput = document.getElementById('entryMileage');
        if (mileageInput) { mileageInput.value = mileage || ''; mileageInput.min = mileage || 0; }
        document.getElementById('modalTitle').textContent =
            `${make} ${model} (${year}) — Plate # ${plate}`;
        document.getElementById('maintenanceType').value = '';
        document.getElementById('maintenanceCost').value = '';
        modal.dataset.entryMake = make;
        modal.dataset.entryModel = model;
        modal.dataset.entryYear = year;
        modal.dataset.entryPlate = plate;
        modal.dataset.entryImage = image;
        Array.from(modal.querySelector('#maintenanceItems').querySelectorAll('.maintenance-row')).slice(1).forEach(row => row.remove());
        const totalEl = modal.querySelector('#totalCost');
        if (totalEl) totalEl.textContent = '$0.00';
        const loggedByInput = modal.querySelector('#loggedBy');
        if (loggedByInput) loggedByInput.value = '';
        modal.querySelector('#discountItems').innerHTML = '';
        const dateInput = modal.querySelector('#entryDate');
        if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);
        try {
          modal.showModal();
        } catch (err) {
          console.error('Failed to open modal:', err);
        }
    });

   
});