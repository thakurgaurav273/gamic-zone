import dotenv from 'dotenv';
dotenv.config();

const testCreateOrder = async () => {
    const payload = {
        amount: 500,
        type: 'reservation',
        entityId: '6973ae3b4c4f5b7932832f81', // Existing reservation ID from user logs
        customerName: 'Test Customer',
        customerPhone: '9876543456'
    };

    try {
        const response = await fetch('http://localhost:3001/api/payments/create-order', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        const data = await response.json();
        console.log('Status:', response.status);
        console.log('Response:', data);
    } catch (error) {
        console.error('Error:', error);
    }
};

testCreateOrder();
