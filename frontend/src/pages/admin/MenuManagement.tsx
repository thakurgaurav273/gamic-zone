import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
    Plus,
    Search,
    Edit2,
    Trash2,
    ChevronLeft,
    ChevronRight,
    Utensils,
    Eye,
    EyeOff,
    Filter,
    CheckCircle2,
    XCircle,
    AlertCircle
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogDescription
} from "@/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { ordersAPI } from "@/lib/api";
import { CATEGORY_LABELS } from "@/lib/constants";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { EmptyState, ErrorState, PageHeader, loadErrorMessage } from "@/components/admin/kit";

export default function MenuManagement() {
    const { toast } = useToast();
    const { confirm } = useConfirmation();
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [items, setItems] = useState<any[]>([]);
    const [categories, setCategories] = useState<any[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [limit] = useState(10);
    const [search, setSearch] = useState("");
    const [category, setCategory] = useState("all");
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<any>(null);
    const [submitting, setSubmitting] = useState(false);

    const [formData, setFormData] = useState({
        name: "",
        category: "",
        price: "",
        description: "",
        available: true
    });

    const loadCategories = async () => {
        try {
            const data = await ordersAPI.getCategories();
            setCategories(data);
            if (data.length > 0 && !formData.category) {
                setFormData(p => ({ ...p, category: data[0].slug }));
            }
        } catch (error) {
            console.error("Failed to load categories", error);
        }
    };

    const loadItems = async () => {
        try {
            setLoading(true);
            const data = await ordersAPI.getMenuItems({
                page,
                limit,
                search,
                category: category === "all" ? undefined : category
            });
            setItems(data.items);
            setTotal(data.total);
            setLoadError(null);
        } catch (error) {
            console.error("Failed to load menu items", error);
            setLoadError(loadErrorMessage(error));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadCategories();
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            loadItems();
        }, 300);
        return () => clearTimeout(timer);
    }, [page, search, category]);

    const handleOpenModal = (item: any = null) => {
        if (item) {
            setEditingItem(item);
            setFormData({
                name: item.name,
                category: item.category,
                price: item.price.toString(),
                description: item.description || "",
                available: item.available
            });
        } else {
            setEditingItem(null);
            setFormData({
                name: "",
                category: categories.length > 0 ? categories[0].slug : "",
                price: "",
                description: "",
                available: true
            });
        }
        setIsModalOpen(true);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            const payload = {
                ...formData,
                price: parseFloat(formData.price)
            };

            if (editingItem) {
                await ordersAPI.updateMenuItem(editingItem.id, payload);
                toast({ title: "Success", description: "Menu item updated successfully" });
            } else {
                await ordersAPI.createMenuItem(payload);
                toast({ title: "Success", description: "Menu item created successfully" });
            }
            setIsModalOpen(false);
            loadItems();
        } catch (error: any) {
            toast({
                title: "Error",
                description: error.message || "Failed to save menu item",
                variant: "destructive"
            });
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (item: any) => {
        confirm({
            title: "Delete Menu Item",
            description: `Are you sure you want to delete "${item.name}"? This action cannot be undone.`,
            onConfirm: async () => {
                try {
                    await ordersAPI.deleteMenuItem(item.id);
                    toast({ title: "Deleted", description: "Menu item has been removed." });
                    loadItems();
                } catch (error: any) {
                    toast({
                        title: "Error",
                        description: error.message || "Failed to delete item",
                        variant: "destructive"
                    });
                }
            }
        });
    };

    const toggleAvailability = async (item: any) => {
        try {
            await ordersAPI.updateMenuItem(item.id, { available: !item.available });
            loadItems();
            toast({
                title: item.available ? "Hidden" : "Published",
                description: `${item.name} is now ${item.available ? 'unavailable' : 'available'}.`
            });
        } catch (error) {
            toast({
                title: "Error",
                description: "Failed to update availability",
                variant: "destructive"
            });
        }
    };

    const totalPages = Math.ceil(total / limit);

    return (
        <div>
            <div>
                <div>
                    <PageHeader
                        title="Food menu"
                        description="What players can order from their phone. Hide an item when it runs out; it comes back with one tap."
                        actions={
                            <>
                                <Button variant="outline" onClick={() => setIsCategoryModalOpen(true)}>
                                    <Filter />
                                    Categories
                                </Button>
                                <Button onClick={() => handleOpenModal()}>
                                    <Plus />
                                    Add item
                                </Button>
                            </>
                        }
                    />
                </div>
            </div>

            <Card className="glass">
                <CardHeader className="pb-3 border-b border-border/50">
                    <div className="flex flex-col md:flex-row gap-4 justify-between items-center">
                        <div className="relative w-full md:w-96">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                            <Input
                                placeholder="Search items..."
                                className="pl-9"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </div>
                        <div className="flex items-center gap-2 w-full md:w-auto">
                            <Filter className="w-4 h-4 text-muted-foreground" />
                            <Select value={category} onValueChange={setCategory}>
                                <SelectTrigger className="w-full md:w-48">
                                    <SelectValue placeholder="Category" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Categories</SelectItem>
                                    {categories.map((cat) => (
                                        <SelectItem key={cat.id} value={cat.slug}>{cat.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="border-b border-border text-xs font-medium text-muted-foreground">
                                <tr>
                                    <th className="px-6 py-3 font-medium">Item</th>
                                    <th className="px-6 py-3 font-medium">Category</th>
                                    <th className="px-6 py-3 font-medium">Price</th>
                                    <th className="px-6 py-3 font-medium">Status</th>
                                    <th className="px-6 py-3 text-right font-medium">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/50">
                                {loading ? (
                                    Array.from({ length: 5 }).map((_, i) => (
                                        <tr key={i}>
                                            <td className="px-6 py-4"><Skeleton className="h-12 w-48" /></td>
                                            <td className="px-6 py-4"><Skeleton className="h-6 w-24" /></td>
                                            <td className="px-6 py-4"><Skeleton className="h-6 w-16" /></td>
                                            <td className="px-6 py-4"><Skeleton className="h-6 w-20" /></td>
                                            <td className="px-6 py-4 text-right"><Skeleton className="h-8 w-24 ml-auto" /></td>
                                        </tr>
                                    ))
                                ) : loadError ? (
                                    <tr>
                                        <td colSpan={5}>
                                            <ErrorState compact message={loadError} onRetry={loadItems} />
                                        </td>
                                    </tr>
                                ) : items.length === 0 ? (
                                    <tr>
                                        <td colSpan={5}>
                                            {search || category !== "all" ? (
                                                <EmptyState
                                                    compact
                                                    icon={Search}
                                                    title="No items match"
                                                    body={search ? `Nothing called "${search}"${category !== "all" ? " in this category" : ""}.` : "This category is empty."}
                                                    action={<Button variant="outline" size="sm" onClick={() => { setSearch(""); setCategory("all"); }}>Clear filters</Button>}
                                                />
                                            ) : (
                                                <EmptyState
                                                    compact
                                                    icon={Utensils}
                                                    title="Your menu is empty"
                                                    body={categories.length === 0
                                                        ? "Start with a category (like Drinks or Snacks), then add what you serve. Players order from their phone and the kitchen sees it live."
                                                        : "Add what you serve, with prices. Players order from their phone and the kitchen sees it live."}
                                                    action={categories.length === 0
                                                        ? <Button size="sm" onClick={() => setIsCategoryModalOpen(true)}><Plus />Add a category</Button>
                                                        : <Button size="sm" onClick={() => handleOpenModal()}><Plus />Add your first item</Button>}
                                                />
                                            )}
                                        </td>
                                    </tr>
                                ) : (
                                    items.map((item) => (
                                        <motion.tr
                                            key={item.id}
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            className="hover:bg-muted/20 transition-colors"
                                        >
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                                                        <Utensils className="w-5 h-5 text-primary" />
                                                    </div>
                                                    <div>
                                                        <div className="font-semibold">{item.name}</div>
                                                        <div className="text-xs text-muted-foreground line-clamp-1 max-w-xs">
                                                            {item.description || "No description"}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <Badge variant="secondary" className="capitalize">
                                                    {categories.find(c => c.slug === item.category)?.name ||
                                                        CATEGORY_LABELS[item.category as keyof typeof CATEGORY_LABELS] ||
                                                        item.category}
                                                </Badge>
                                            </td>
                                            <td className="tabular px-6 py-4 font-medium text-foreground">
                                                ₹{item.price}
                                            </td>
                                            <td className="px-6 py-4">
                                                {item.available ? (
                                                    <div className="flex items-center gap-1.5 text-success text-xs font-medium">
                                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                                        Available
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-1.5 text-muted-foreground text-xs font-medium">
                                                        <XCircle className="w-3.5 h-3.5" />
                                                        Unavailable
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                <div className="flex justify-end gap-1">
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8"
                                                        onClick={() => toggleAvailability(item)}
                                                        title={item.available ? "Mark as Unavailable" : "Mark as Available"}
                                                    >
                                                        {item.available ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8"
                                                        onClick={() => handleOpenModal(item)}
                                                    >
                                                        <Edit2 className="w-4 h-4" />
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-destructive hover:text-destructive"
                                                        onClick={() => handleDelete(item)}
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </Button>
                                                </div>
                                            </td>
                                        </motion.tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {total > limit && <div className="px-6 py-4 border-t border-border/50 flex items-center justify-between">
                        <span className="text-sm text-muted-foreground">
                            Total {total} items
                        </span>
                        <div className="flex items-center gap-4">
                            <span className="text-sm font-medium">
                                Page {page} of {totalPages || 1}
                            </span>
                            <div className="flex gap-1">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPage(p => Math.max(1, p - 1))}
                                    disabled={page === 1}
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                                    disabled={page === totalPages || totalPages === 0}
                                >
                                    <ChevronRight className="w-4 h-4" />
                                </Button>
                            </div>
                        </div>
                    </div>}
                </CardContent>
            </Card>

            <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
                <DialogContent className="sm:max-w-md glass">
                    <DialogHeader>
                        <DialogTitle>
                            {editingItem ? "Edit Menu Item" : "Add New Menu Item"}
                        </DialogTitle>
                        <DialogDescription>
                            Enter the details for the menu item below.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleSubmit} className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="name">Item Name</Label>
                            <Input
                                id="name"
                                required
                                value={formData.name}
                                onChange={(e) => setFormData(p => ({ ...p, name: e.target.value }))}
                                placeholder="e.g. Masala Dosa"
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="category">Category</Label>
                                <Select
                                    value={formData.category}
                                    onValueChange={(v) => setFormData(p => ({ ...p, category: v }))}
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {categories.map((cat) => (
                                            <SelectItem key={cat.id} value={cat.slug}>{cat.name}</SelectItem>
                                        ))}
                                        {/* Fallback for legacy categories */}
                                        {categories.length === 0 && Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                                            <SelectItem key={key} value={key}>{label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="price">Price (₹)</Label>
                                <Input
                                    id="price"
                                    type="number"
                                    required
                                    value={formData.price}
                                    onChange={(e) => setFormData(p => ({ ...p, price: e.target.value }))}
                                    placeholder="0.00"
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="description">Description</Label>
                            <Input
                                id="description"
                                value={formData.description}
                                onChange={(e) => setFormData(p => ({ ...p, description: e.target.value }))}
                                placeholder="Brief description of the item"
                            />
                        </div>
                        <div className="flex items-center justify-between pt-2">
                            <Label htmlFor="available" className="cursor-pointer">Available for Ordering</Label>
                            <Switch
                                id="available"
                                checked={formData.available}
                                onCheckedChange={(v) => setFormData(p => ({ ...p, available: v }))}
                            />
                        </div>
                        <DialogFooter className="pt-4">
                            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={submitting}>
                                {submitting ? "Saving..." : editingItem ? "Update Item" : "Create Item"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
            <CategoryManagementModal
                isOpen={isCategoryModalOpen}
                onClose={() => setIsCategoryModalOpen(false)}
                categories={categories}
                onUpdate={loadCategories}
            />
        </div>
    );
}

function CategoryManagementModal({ isOpen, onClose, categories, onUpdate }: any) {
    const { toast } = useToast();
    const { confirm } = useConfirmation();
    const [submitting, setSubmitting] = useState(false);
    const [editingCategory, setEditingCategory] = useState<any>(null);
    const [formData, setFormData] = useState({
        name: "",
        slug: "",
        order: "0"
    });

    const resetForm = () => {
        setEditingCategory(null);
        setFormData({ name: "", slug: "", order: "0" });
    };

    const handleEdit = (cat: any) => {
        setEditingCategory(cat);
        setFormData({
            name: cat.name,
            slug: cat.slug,
            order: cat.order.toString()
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            const payload = {
                ...formData,
                order: parseInt(formData.order) || 0,
                slug: formData.slug || formData.name.toLowerCase().replace(/\s+/g, '-')
            };

            if (editingCategory) {
                await ordersAPI.updateCategory(editingCategory.id, payload);
                toast({ title: "Updated", description: "Category updated successfully" });
            } else {
                await ordersAPI.createCategory(payload);
                toast({ title: "Created", description: "Category created successfully" });
            }
            resetForm();
            onUpdate();
        } catch (error: any) {
            toast({
                title: "Error",
                description: error.message || "Failed to save category",
                variant: "destructive"
            });
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (cat: any) => {
        confirm({
            title: "Delete Category",
            description: `Are you sure you want to delete "${cat.name}"? This will only work if no items are using it.`,
            onConfirm: async () => {
                try {
                    await ordersAPI.deleteCategory(cat.id);
                    toast({ title: "Deleted", description: "Category deleted successfully" });
                    onUpdate();
                } catch (error: any) {
                    toast({
                        title: "Error",
                        description: error.message || "Failed to delete category",
                        variant: "destructive"
                    });
                }
            }
        });
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-xl glass max-h-[90vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle>Manage Menu Categories</DialogTitle>
                    <DialogDescription>
                        Add or edit categories for your menu items.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto py-4 space-y-6">
                    {/* Add/Edit Form */}
                    <Card className="bg-muted/30 border-dashed">
                        <CardHeader className="py-3">
                            <CardTitle className="text-sm font-medium">
                                {editingCategory ? "Edit Category" : "Add New Category"}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="py-0 pb-4">
                            <form onSubmit={handleSubmit} className="flex flex-col md:flex-row gap-4 items-end">
                                <div className="space-y-1 flex-[2] w-full">
                                    <Label htmlFor="cat-name" className="text-xs">Category Name</Label>
                                    <Input
                                        id="cat-name"
                                        value={formData.name}
                                        onChange={(e) => setFormData(p => ({ ...p, name: e.target.value }))}
                                        placeholder="e.g. Desserts"
                                        required
                                        className="w-full"
                                    />
                                </div>
                                <div className="space-y-1 flex-[1.5] w-full">
                                    <Label htmlFor="cat-slug" className="text-xs">Slug (Optional)</Label>
                                    <Input
                                        id="cat-slug"
                                        value={formData.slug}
                                        onChange={(e) => setFormData(p => ({ ...p, slug: e.target.value }))}
                                        placeholder="desserts"
                                        className="w-full"
                                    />
                                </div>
                                <div className="space-y-1 w-20">
                                    <Label htmlFor="cat-order" className="text-xs">Order</Label>
                                    <Input
                                        id="cat-order"
                                        type="number"
                                        value={formData.order}
                                        onChange={(e) => setFormData(p => ({ ...p, order: e.target.value }))}
                                        className="w-full text-center"
                                    />
                                </div>
                                <div className="flex gap-2">
                                    <Button type="submit" disabled={submitting} className="whitespace-nowrap">
                                        {editingCategory ? "Update" : "Add"}
                                    </Button>
                                    {editingCategory && (
                                        <Button type="button" variant="ghost" size="icon" onClick={resetForm} className="h-10 w-10">
                                            <XCircle className="w-5 h-5" />
                                        </Button>
                                    )}
                                </div>
                            </form>
                        </CardContent>
                    </Card>

                    {/* Categories List */}
                    <div className="space-y-2">
                        <Label className="text-sm font-semibold">Existing Categories</Label>
                        <div className="divide-y border rounded-lg overflow-hidden glass">
                            {categories.length === 0 ? (
                                <div className="p-8 text-center text-muted-foreground italic text-sm">
                                    No dynamic categories yet. Add one above.
                                </div>
                            ) : (
                                categories.map((cat: any) => (
                                    <div key={cat.id} className="p-3 flex items-center justify-between hover:bg-muted/20 transition-colors">
                                        <div>
                                            <div className="font-medium text-sm">{cat.name}</div>
                                            <div className="text-xs text-muted-foreground font-mono">{cat.slug} (Order: {cat.order})</div>
                                        </div>
                                        <div className="flex gap-1">
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7"
                                                onClick={() => handleEdit(cat)}
                                            >
                                                <Edit2 className="w-3.5 h-3.5" />
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 text-destructive"
                                                onClick={() => handleDelete(cat)}
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </Button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>

                <DialogFooter className="border-t pt-4">
                    <Button variant="outline" onClick={onClose}>Close</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}


