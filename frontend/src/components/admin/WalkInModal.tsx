import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { activitiesAPI, reservationsAPI, sessionsAPI, ordersAPI } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { UserPlus, Timer, Gamepad2, Smartphone, Utensils, Plus, Minus, Trash2 } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MENU_ITEMS } from "@/lib/constants";

interface WalkInModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
}

export function WalkInModal({ isOpen, onClose, onSuccess }: WalkInModalProps) {
    const { toast } = useToast();
    const [loading, setLoading] = useState(false);
    const [activities, setActivities] = useState<any[]>([]);
    const [menuItems, setMenuItems] = useState<any[]>([]);
    const [selectedActivity, setSelectedActivity] = useState<any>(null);
    const [activeTab, setActiveTab] = useState("gaming");
    const [cart, setCart] = useState<any[]>([]);
    const [categories, setCategories] = useState<any[]>([]);
    const [selectedMenuCategory, setSelectedMenuCategory] = useState<string>("all");

    const [formData, setFormData] = useState({
        customerName: "",
        customerPhone: "",
        activityId: "",
        unitId: "auto",
        duration: "60",
        action: "session" as "session" | "queue",
        type: "gaming" as "gaming" | "food" | "both"
    });

    useEffect(() => {
        if (isOpen) {
            loadActivities();
            loadCategories();
            loadMenuItems();
        }
    }, [isOpen]);

    const loadCategories = async () => {
        try {
            const data = await ordersAPI.getCategories();
            if (data && data.length > 0) {
                setCategories(data);
            }
        } catch (error) {
            console.error("Failed to load categories", error);
        }
    };

    const loadActivities = async () => {
        try {
            const data = await activitiesAPI.getAll(true);
            setActivities(data);
        } catch (error) {
            console.error("Failed to load activities", error);
        }
    };

    const loadMenuItems = async () => {
        try {
            const response = await ordersAPI.getMenuItems({ available: true, limit: 100 });
            if (response && response.items && response.items.length > 0) {
                setMenuItems(response.items);
            } else {
                setMenuItems(MENU_ITEMS);
            }
        } catch (error) {
            console.error("Failed to load menu items, using local data", error);
            setMenuItems(MENU_ITEMS);
        }
    };

    const handleActivityChange = (activityId: string) => {
        const activity = activities.find(a => a.id === activityId || a._id === activityId);
        setSelectedActivity(activity);
        setFormData(prev => ({ ...prev, activityId, unitId: "auto" }));
    };

    const addToCart = (item: any) => {
        setCart(prev => {
            const existing = prev.find(i => i.id === item.id);
            if (existing) {
                return prev.map(i => i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i);
            }
            return [...prev, { ...item, quantity: 1 }];
        });
    };

    const removeFromCart = (itemId: string) => {
        setCart(prev => prev.filter(i => i.id !== itemId));
    };

    const updateQuantity = (itemId: string, delta: number) => {
        setCart(prev => prev.map(i => {
            if (i.id === itemId) {
                const newQty = Math.max(1, i.quantity + delta);
                return { ...i, quantity: newQty };
            }
            return i;
        }));
    };

    const totalCartAmount = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!formData.customerName || !formData.customerPhone) {
            toast({
                title: "Missing Information",
                description: "Customer details are required.",
                variant: "destructive"
            });
            return;
        }

        const hasGaming = formData.activityId !== "";
        const hasFood = cart.length > 0;

        if (!hasGaming && !hasFood) {
            toast({
                title: "No Selection",
                description: "Please select an activity or add food items.",
                variant: "destructive"
            });
            return;
        }

        setLoading(true);
        try {
            let gameResponse = null;

            // Handle Gaming
            if (hasGaming) {
                if (formData.action === "session" && formData.unitId !== "auto") {
                    gameResponse = await sessionsAPI.create({
                        customerName: formData.customerName,
                        customerPhone: formData.customerPhone,
                        activityId: formData.activityId,
                        unitId: formData.unitId,
                        duration: parseInt(formData.duration),
                        startTime: new Date().toISOString(),
                        paymentStatus: "offline",
                        status: "active"
                    });
                } else {
                    gameResponse = await reservationsAPI.joinQueue({
                        activityId: formData.activityId,
                        customerName: formData.customerName,
                        customerPhone: formData.customerPhone,
                        duration: parseInt(formData.duration),
                        paymentStatus: "offline"
                    });
                }
            }

            // Handle Food
            if (hasFood) {
                await ordersAPI.create({
                    customerName: formData.customerName,
                    customerPhone: formData.customerPhone,
                    items: cart.map(i => ({ menuItemId: i.id, quantity: i.quantity, price: i.price })),
                    paymentStatus: "offline",
                    status: "confirmed",
                    sessionId: gameResponse?.id || gameResponse?.sessionId || gameResponse?._id // Link to session if created
                });
            }

            toast({
                title: "Success",
                description: "Manual entry processed successfully."
            });

            onSuccess();
            onClose();
            // Reset form
            setCart([]);
            setFormData({
                customerName: "",
                customerPhone: "",
                activityId: "",
                unitId: "auto",
                duration: "60",
                action: "session",
                type: "gaming"
            });
        } catch (error: any) {
            toast({
                title: "Error",
                description: error.message || "Failed to process walk-in.",
                variant: "destructive"
            });
        } finally {
            setLoading(false);
        }
    };

    const isGamingSelected = formData.activityId !== "";
    const isFoodSelected = cart.length > 0;

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[500px] glass">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <UserPlus className="w-5 h-5 text-primary" />
                        New Walk-In Customer
                    </DialogTitle>
                    <DialogDescription>
                        Add a customer to the queue or start a session manually.
                    </DialogDescription>
                </DialogHeader>

                <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                    <TabsList className="grid w-full grid-cols-2 bg-muted/50">
                        <TabsTrigger value="gaming" className="flex items-center gap-2 relative">
                            <Gamepad2 className="w-4 h-4" />
                            Gaming
                            {isGamingSelected && (
                                <Badge className="absolute -top-1 -right-1 h-2 w-2 p-0 rounded-full" />
                            )}
                        </TabsTrigger>
                        <TabsTrigger value="food" className="flex items-center gap-2 relative">
                            <Utensils className="w-4 h-4" />
                            Food & Cafe
                            {isFoodSelected && (
                                <Badge className="absolute -top-1 -right-1 h-4 w-4 p-0 flex items-center justify-center text-[10px]" variant="default">
                                    {cart.length}
                                </Badge>
                            )}
                        </TabsTrigger>
                    </TabsList>

                    <form onSubmit={handleSubmit} className="space-y-4 py-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="name">Customer Name</Label>
                                <Input
                                    id="name"
                                    placeholder="John Doe"
                                    value={formData.customerName}
                                    onChange={e => setFormData(prev => ({ ...prev, customerName: e.target.value }))}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="phone">Phone Number</Label>
                                <Input
                                    id="phone"
                                    placeholder="9876543210"
                                    value={formData.customerPhone}
                                    onChange={e => setFormData(prev => ({ ...prev, customerPhone: e.target.value }))}
                                    required
                                />
                            </div>
                        </div>

                        <TabsContent value="gaming" className="space-y-4 mt-0">
                            <div className="space-y-2">
                                <Label>Select Activity</Label>
                                <Select value={formData.activityId} onValueChange={handleActivityChange}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Select activity" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {activities.map(activity => (
                                            <SelectItem key={activity.id || activity._id} value={activity.id || activity._id}>
                                                {activity.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label>Duration (Minutes)</Label>
                                    <Select
                                        value={formData.duration}
                                        onValueChange={v => setFormData(prev => ({ ...prev, duration: v }))}
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="30">30 Minutes</SelectItem>
                                            <SelectItem value="60">60 Minutes</SelectItem>
                                            <SelectItem value="90">90 Minutes</SelectItem>
                                            <SelectItem value="120">120 Minutes</SelectItem>
                                            <SelectItem value="180">3 Hours</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <Label>Unit / Station</Label>
                                    <Select
                                        value={formData.unitId}
                                        onValueChange={v => setFormData(prev => ({ ...prev, unitId: v }))}
                                        disabled={!selectedActivity}
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Auto Assign" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="auto">Auto (Next Available)</SelectItem>
                                            {selectedActivity?.units?.map((unit: any) => (
                                                <SelectItem
                                                    key={unit.id}
                                                    value={unit.id}
                                                    disabled={unit.status === 'occupied'}
                                                >
                                                    {unit.name} {unit.status === 'occupied' ? '(Occupied)' : ''}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="flex items-center gap-4 pt-2">
                                <Button
                                    type="button"
                                    variant={formData.action === 'session' ? 'default' : 'outline'}
                                    className="flex-1"
                                    onClick={() => setFormData(p => ({ ...p, action: 'session' }))}
                                >
                                    Start Now
                                </Button>
                                <Button
                                    type="button"
                                    variant={formData.action === 'queue' ? 'default' : 'outline'}
                                    className="flex-1"
                                    onClick={() => setFormData(p => ({ ...p, action: 'queue' }))}
                                >
                                    To Queue
                                </Button>
                            </div>
                        </TabsContent>

                        <TabsContent value="food" className="space-y-4 mt-0">
                            <div className="flex gap-1 overflow-x-auto pb-2 scrollbar-hide">
                                <Button
                                    type="button"
                                    variant={selectedMenuCategory === 'all' ? 'default' : 'outline'}
                                    size="sm"
                                    className="h-7 text-xs px-3"
                                    onClick={() => setSelectedMenuCategory('all')}
                                >
                                    All
                                </Button>
                                {categories.map(cat => (
                                    <Button
                                        key={cat.slug}
                                        type="button"
                                        variant={selectedMenuCategory === cat.slug ? 'default' : 'outline'}
                                        size="sm"
                                        className="h-7 text-xs px-3"
                                        onClick={() => setSelectedMenuCategory(cat.slug)}
                                    >
                                        {cat.name}
                                    </Button>
                                ))}
                            </div>
                            <div className="grid grid-cols-2 gap-4 h-[260px]">
                                <div className="border border-border/50 rounded-lg p-2 flex flex-col">
                                    <Label className="mb-2 px-1 text-xs">Menu Items</Label>
                                    <ScrollArea className="flex-1">
                                        <div className="space-y-1">
                                            {menuItems
                                                .filter(item => selectedMenuCategory === 'all' || item.category === selectedMenuCategory)
                                                .map(item => (
                                                    <div key={item.id} className="flex items-center justify-between p-2 hover:bg-secondary/50 rounded-md group transition-colors">
                                                        <div className="text-sm">
                                                            <div className="font-medium">{item.name}</div>
                                                            <div className="text-primary font-bold text-xs">₹{item.price}</div>
                                                        </div>
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            variant="ghost"
                                                            className="h-7 w-7 opacity-0 group-hover:opacity-100"
                                                            onClick={() => addToCart(item)}
                                                        >
                                                            <Plus className="h-4 w-4" />
                                                        </Button>
                                                    </div>
                                                ))}
                                        </div>
                                    </ScrollArea>
                                </div>

                                <div className="border border-border/50 rounded-lg p-2 flex flex-col bg-card/30">
                                    <Label className="mb-2 px-1 flex justify-between">
                                        Order Cart
                                        {cart.length > 0 && <span className="text-xs text-primary font-bold">Total: ₹{totalCartAmount}</span>}
                                    </Label>
                                    <ScrollArea className="flex-1">
                                        {cart.length === 0 ? (
                                            <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                                                Cart is empty
                                            </div>
                                        ) : (
                                            <div className="space-y-2">
                                                {cart.map(item => (
                                                    <div key={item.id} className="text-sm bg-background/50 p-2 rounded-md space-y-1">
                                                        <div className="flex justify-between font-medium">
                                                            <span>{item.name}</span>
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                className="h-5 w-5 text-destructive"
                                                                onClick={() => removeFromCart(item.id)}
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </Button>
                                                        </div>
                                                        <div className="flex items-center justify-between">
                                                            <span className="text-xs font-bold text-primary">₹{item.price * item.quantity}</span>
                                                            <div className="flex items-center gap-2">
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="outline"
                                                                    className="h-6 w-6"
                                                                    onClick={() => updateQuantity(item.id, -1)}
                                                                >
                                                                    <Minus className="h-3 w-3" />
                                                                </Button>
                                                                <span className="w-4 text-center text-xs">{item.quantity}</span>
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="outline"
                                                                    className="h-6 w-6"
                                                                    onClick={() => updateQuantity(item.id, 1)}
                                                                >
                                                                    <Plus className="h-3 w-3" />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </ScrollArea>
                                </div>
                            </div>
                        </TabsContent>

                        <div className="flex justify-end gap-2 pt-2 border-t border-border/50 mt-4">
                            <Button type="button" variant="outline" onClick={onClose}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={loading} className="px-8">
                                {loading ? "Processing..." : (isGamingSelected && isFoodSelected)
                                    ? `Proces Combined Walk-In (₹${totalCartAmount})`
                                    : isGamingSelected
                                        ? (formData.action === 'session' ? "Start Gaming Now" : "Add to Gaming Queue")
                                        : `Place Food Order (₹${totalCartAmount})`}
                            </Button>
                        </div>
                    </form>
                </Tabs>
            </DialogContent>
        </Dialog>
    );
}
