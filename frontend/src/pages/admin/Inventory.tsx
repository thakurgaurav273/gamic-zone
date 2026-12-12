import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { inventoryAPI, activitiesAPI } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Plus, Search, Package, AlertTriangle, Edit, Trash2, Settings, X as XIcon, Download, Upload, ChevronLeft, ChevronRight, Trash } from "lucide-react";
import { formatCurrency } from "@/lib/types";
import { CSVImportDialog } from "@/components/admin/CSVImportDialog";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, loadErrorMessage } from "@/components/admin/kit";

export default function Inventory() {
  const { toast } = useToast();
  const { confirm, ConfirmationDialog } = useConfirmation();
  const [items, setItems] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, pages: 0 });
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [stats, setStats] = useState({
    totalItems: 0,
    equipment: 0,
    consumables: 0,
    lowStock: 0,
  });

  useEffect(() => {
    setSelectedItems(new Set());
    loadData(1);
    loadStats();
  }, [selectedCategory, selectedType, lowStockOnly, searchTerm]);

  const loadStats = async () => {
    try {
      // Always load unfiltered stats to show total counts across all items
      const statsData = await inventoryAPI.getStats();
      setStats(statsData);
    } catch (error: any) {
      console.error("Failed to load inventory stats:", error);
    }
  };

  const handleExport = async () => {
    try {
      await inventoryAPI.exportItems();
      toast({
        title: "Success",
        description: "Inventory exported successfully.",
      });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to export inventory.",
        variant: "destructive",
      });
    }
  };

  const loadData = async (page = pagination.page, limit = pagination.limit) => {
    try {
      setLoading(true);
      const queryParams: any = {
        page,
        limit,
      };

      if (selectedCategory !== "all") queryParams.categoryId = selectedCategory;
      if (selectedType !== "all") queryParams.type = selectedType;
      if (lowStockOnly) queryParams.lowStock = true;
      if (searchTerm) queryParams.search = searchTerm;

      const [itemsData, categoriesData, activitiesData] = await Promise.all([
        inventoryAPI.getItems(queryParams),
        inventoryAPI.getCategories(),
        activitiesAPI.getAll(),
      ]);

      setItems(itemsData.items || itemsData || []);
      setCategories(categoriesData || []);
      setActivities(activitiesData || []);

      if (itemsData.pagination) {
        setPagination(itemsData.pagination);
      }
      setLoadError(null);
    } catch (error: any) {
      console.error("Failed to load inventory:", error);
      setLoadError(loadErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const handleCreateItem = async (itemData: any) => {
    try {
      if (editingItem) {
        await inventoryAPI.updateItem(editingItem.id, itemData);
        toast({
          title: "Success",
          description: "Inventory item updated successfully.",
        });
      } else {
        await inventoryAPI.createItem(itemData);
        toast({
          title: "Success",
          description: "Inventory item created successfully.",
        });
      }
      setIsDialogOpen(false);
      setEditingItem(null);
      loadData();
      loadStats();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to save inventory item.",
        variant: "destructive",
      });
    }
  };

  const handleDeleteItem = async (id: string) => {
    confirm({
      title: "Delete Item?",
      description: "Are you sure you want to delete this item? This action cannot be undone.",
      variant: "destructive",
      confirmText: "Delete",
      cancelText: "Cancel",
      onConfirm: async () => {
        try {
          await inventoryAPI.deleteItem(id);
          toast({
            title: "Success",
            description: "Inventory item deleted successfully.",
          });
          setSelectedItems(new Set());
          loadData();
          loadStats();
        } catch (error: any) {
          toast({
            title: "Error",
            description: error.message || "Failed to delete inventory item.",
            variant: "destructive",
          });
          throw error;
        }
      },
    });
  };

  const handleBulkDelete = async () => {
    if (selectedItems.size === 0) return;

    confirm({
      title: "Delete Items?",
      description: `Are you sure you want to delete ${selectedItems.size} item(s)? This action cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      cancelText: "Cancel",
      onConfirm: async () => {
        try {
          const ids = Array.from(selectedItems);
          const result = await inventoryAPI.bulkDeleteItems(ids);
          toast({
            title: "Success",
            description: result.message || `${selectedItems.size} item(s) deleted successfully.`,
          });
          setSelectedItems(new Set());
          loadData();
          loadStats();
        } catch (error: any) {
          toast({
            title: "Error",
            description: error.message || "Failed to delete items.",
            variant: "destructive",
          });
          throw error;
        }
      },
    });
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const allIds = new Set(items.map(item => item.id));
      setSelectedItems(allIds);
    } else {
      setSelectedItems(new Set());
    }
  };

  const handleSelectItem = (id: string, checked: boolean) => {
    const newSelected = new Set(selectedItems);
    if (checked) {
      newSelected.add(id);
    } else {
      newSelected.delete(id);
    }
    setSelectedItems(newSelected);
  };

  return (
    <>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-sans text-[1.5rem] font-semibold leading-tight tracking-[-0.015em]">Inventory</h1>
            <p className="mt-1 text-sm text-muted-foreground">Equipment, consumables and kitchen stock, with alerts when something runs low.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedItems.size > 0 && (
              <Button
                variant="destructive"
                onClick={handleBulkDelete}
                className="mr-2"
              >
                <Trash className="h-4 w-4 mr-2" />
                Delete {selectedItems.size} item(s)
              </Button>
            )}
            <Button variant="outline" onClick={handleExport}>
              <Download className="h-4 w-4 mr-2" />
              Export CSV
            </Button>
            <Button variant="outline" onClick={() => setIsImportDialogOpen(true)}>
              <Upload className="h-4 w-4 mr-2" />
              Import CSV
            </Button>
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
              <DialogTrigger asChild>
                <Button onClick={() => setEditingItem(null)}>
                  <Plus className="h-4 w-4" />
                  Add item
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{editingItem ? "Edit Item" : "Add New Item"}</DialogTitle>
                </DialogHeader>
                <ItemForm
                  item={editingItem}
                  categories={categories}
                  onSubmit={handleCreateItem}
                  onCancel={() => {
                    setIsDialogOpen(false);
                    setEditingItem(null);
                  }}
                />
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <CSVImportDialog
          open={isImportDialogOpen}
          onOpenChange={setIsImportDialogOpen}
          onImportComplete={() => {
            loadData(pagination.page);
            loadStats();
          }}
          importFunction={inventoryAPI.importItems}
        />

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Total Items</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalItems}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Low Stock</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-warning">{stats.lowStock}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Equipment</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.equipment}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Consumables</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.consumables}</div>
            </CardContent>
          </Card>
        </div>

        {/* Search Bar */}
        <div className="w-full">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search items by name, SKU, description, brand, model, or location..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-10 h-11 text-base"
            />
            {searchTerm && (
              <Button
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8"
                onClick={() => setSearchTerm("")}
              >
                <XIcon className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        {/* Filters */}
        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label>Category</Label>
                <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={selectedType} onValueChange={setSelectedType}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="equipment">Equipment</SelectItem>
                    <SelectItem value="consumable">Consumable</SelectItem>
                    <SelectItem value="furniture">Furniture</SelectItem>
                    <SelectItem value="electronics">Electronics</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Options</Label>
                <div className="flex items-center space-x-2 pt-2">
                  <input
                    type="checkbox"
                    id="lowStock"
                    checked={lowStockOnly}
                    onChange={(e) => setLowStockOnly(e.target.checked)}
                    className="rounded"
                  />
                  <Label htmlFor="lowStock" className="cursor-pointer">
                    Low Stock Only
                  </Label>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Items Table */}
        <Card>
          <CardHeader>
            <CardTitle>Inventory Items</CardTitle>
            <CardDescription>
              {pagination.total} {pagination.total === 1 ? 'item' : 'items'}, page {pagination.page} of {Math.max(1, pagination.pages)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">
                    <input
                      type="checkbox"
                      checked={items.length > 0 && selectedItems.size === items.length}
                      onChange={(e) => handleSelectAll(e.target.checked)}
                      className="rounded border-gray-300"
                    />
                  </TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Stock</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 10 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell><Skeleton className="h-4 w-4 rounded" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                      <TableCell><Skeleton className="h-6 w-20 rounded-full" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          <Skeleton className="h-8 w-8 rounded-md" />
                          <Skeleton className="h-8 w-8 rounded-md" />
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="p-0">
                      {loadError ? (
                        <ErrorState compact message={loadError} onRetry={() => loadData()} />
                      ) : searchTerm || selectedCategory !== "all" || selectedType !== "all" || lowStockOnly ? (
                        <EmptyState compact icon={Search} title="No items match these filters" body="Clear the search or filters to see everything." />
                      ) : (
                        <EmptyState
                          compact
                          icon={Package}
                          title="Nothing tracked yet"
                          body="Add controllers, cues, headsets and kitchen supplies to know what you have and get warned before it runs out. Have a spreadsheet? Import it as CSV."
                          action={<Button size="sm" onClick={() => { setEditingItem(null); setIsDialogOpen(true); }}><Plus />Add an item</Button>}
                          secondary={<Button size="sm" variant="outline" onClick={() => setIsImportDialogOpen(true)}>Import CSV</Button>}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => {
                    const itemId = item.id;
                    const isSelected = selectedItems.has(itemId);
                    return (
                      <TableRow
                        key={itemId}
                        className={isSelected ? "bg-muted/50" : ""}
                      >
                        <TableCell>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => handleSelectItem(itemId, e.target.checked)}
                            className="rounded border-gray-300"
                          />
                        </TableCell>
                        <TableCell className="font-mono text-sm">{item.sku}</TableCell>
                        <TableCell className="font-medium">{item.name}</TableCell>
                        <TableCell>
                          {item.category?.name || "N/A"}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{item.type}</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              item.status === "active"
                                ? "default"
                                : item.status === "maintenance"
                                  ? "secondary"
                                  : "destructive"
                            }
                          >
                            {item.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {item.stockTracking === "quantity" ? (
                            <div className="flex items-center gap-2">
                              <span>{item.currentStock || 0} {item.unit || 'pieces'}</span>
                              {item.currentStock <= item.minStockLevel && (
                                <AlertTriangle className="h-4 w-4 text-warning" />
                              )}
                              <span className="text-xs text-muted-foreground">
                                (min: {item.minStockLevel || 0})
                              </span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">N/A</span>
                          )}
                        </TableCell>
                        <TableCell>{item.location || "N/A"}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setEditingItem(item);
                                setIsDialogOpen(true);
                              }}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteItem(item.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
            {!loading && pagination.pages > 1 && (
              <div className="flex items-center justify-between mt-4 pt-4 border-t border-border">
                <div className="text-sm text-muted-foreground">
                  Showing {(pagination.page - 1) * pagination.limit + 1} to {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} items
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadData(pagination.page - 1)}
                    disabled={pagination.page === 1 || loading}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.min(5, pagination.pages) }, (_, i) => {
                      let pageNum;
                      if (pagination.pages <= 5) {
                        pageNum = i + 1;
                      } else if (pagination.page <= 3) {
                        pageNum = i + 1;
                      } else if (pagination.page >= pagination.pages - 2) {
                        pageNum = pagination.pages - 4 + i;
                      } else {
                        pageNum = pagination.page - 2 + i;
                      }
                      return (
                        <Button
                          key={pageNum}
                          variant={pagination.page === pageNum ? "default" : "outline"}
                          size="sm"
                          onClick={() => loadData(pageNum)}
                          disabled={loading}
                          className="w-10"
                        >
                          {pageNum}
                        </Button>
                      );
                    })}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadData(pagination.page + 1)}
                    disabled={pagination.page === pagination.pages || loading}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      <ConfirmationDialog />
    </>
  );
}

function ItemForm({ item, categories, onSubmit, onCancel }: any) {
  const [formData, setFormData] = useState({
    name: item?.name || "",
    sku: item?.sku || "",
    categoryId: item?.categoryId || "",
    type: item?.type || "equipment",
    description: item?.description || "",
    brand: item?.brand || "",
    itemModel: item?.itemModel || "",
    status: item?.status || "active",
    stockTracking: item?.stockTracking || "none",
    currentStock: item?.currentStock || 0,
    minStockLevel: item?.minStockLevel || 0,
    maxStockLevel: item?.maxStockLevel || 0,
    unit: item?.unit || "pieces",
    location: item?.location || "",
    costPrice: item?.costPrice || 0,
    sellingPrice: item?.sellingPrice || 0,
    purchaseDate: item?.purchaseDate ? new Date(item.purchaseDate).toISOString().split('T')[0] : "",
    warrantyExpiry: item?.warrantyExpiry ? new Date(item.warrantyExpiry).toISOString().split('T')[0] : "",
    notes: item?.notes || "",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const submitData = {
      ...formData,
      categoryId: formData.categoryId,
      purchaseDate: formData.purchaseDate ? new Date(formData.purchaseDate) : undefined,
      warrantyExpiry: formData.warrantyExpiry ? new Date(formData.warrantyExpiry) : undefined,
      currentStock: formData.stockTracking === "quantity" ? Number(formData.currentStock) : undefined,
      minStockLevel: formData.stockTracking === "quantity" ? Number(formData.minStockLevel) : undefined,
      maxStockLevel: formData.stockTracking === "quantity" ? Number(formData.maxStockLevel) : undefined,
      costPrice: Number(formData.costPrice) || undefined,
      sellingPrice: Number(formData.sellingPrice) || undefined,
    };
    onSubmit(submitData);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="name">Name *</Label>
          <Input
            id="name"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sku">SKU</Label>
          <Input
            id="sku"
            value={formData.sku}
            onChange={(e) => setFormData({ ...formData, sku: e.target.value.toUpperCase() })}
            placeholder="Auto-generated if empty"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="categoryId">Category *</Label>
          <Select
            value={formData.categoryId}
            onValueChange={(value) => setFormData({ ...formData, categoryId: value })}
            required
          >
            <SelectTrigger>
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent>
              {categories.map((cat: any) => (
                <SelectItem key={cat.id} value={cat.id}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="type">Type *</Label>
          <Select
            value={formData.type}
            onValueChange={(value) => setFormData({ ...formData, type: value })}
            required
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="equipment">Equipment</SelectItem>
              <SelectItem value="consumable">Consumable</SelectItem>
              <SelectItem value="furniture">Furniture</SelectItem>
              <SelectItem value="electronics">Electronics</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Input
          id="description"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="brand">Brand</Label>
          <Input
            id="brand"
            value={formData.brand}
            onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="itemModel">Model</Label>
          <Input
            id="itemModel"
            value={formData.itemModel}
            onChange={(e) => setFormData({ ...formData, itemModel: e.target.value })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="status">Status</Label>
          <Select
            value={formData.status}
            onValueChange={(value) => setFormData({ ...formData, status: value })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
              <SelectItem value="maintenance">Maintenance</SelectItem>
              <SelectItem value="retired">Retired</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="stockTracking">Stock Tracking</Label>
          <Select
            value={formData.stockTracking}
            onValueChange={(value) => setFormData({ ...formData, stockTracking: value })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              <SelectItem value="quantity">Quantity</SelectItem>
              <SelectItem value="serialized">Serialized</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {formData.stockTracking === "quantity" && (
        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="currentStock">Current Stock</Label>
            <Input
              id="currentStock"
              type="number"
              value={formData.currentStock}
              onChange={(e) => setFormData({ ...formData, currentStock: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="minStockLevel">Min Stock Level</Label>
            <Input
              id="minStockLevel"
              type="number"
              value={formData.minStockLevel}
              onChange={(e) => setFormData({ ...formData, minStockLevel: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="maxStockLevel">Max Stock Level</Label>
            <Input
              id="maxStockLevel"
              type="number"
              value={formData.maxStockLevel}
              onChange={(e) => setFormData({ ...formData, maxStockLevel: Number(e.target.value) })}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="unit">Unit</Label>
          <Input
            id="unit"
            value={formData.unit}
            onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
            placeholder="pieces, kg, liters, etc."
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="location">Location</Label>
          <Input
            id="location"
            value={formData.location}
            onChange={(e) => setFormData({ ...formData, location: e.target.value })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="costPrice">Cost Price (₹)</Label>
          <Input
            id="costPrice"
            type="number"
            value={formData.costPrice}
            onChange={(e) => setFormData({ ...formData, costPrice: Number(e.target.value) })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sellingPrice">Selling Price (₹)</Label>
          <Input
            id="sellingPrice"
            type="number"
            value={formData.sellingPrice}
            onChange={(e) => setFormData({ ...formData, sellingPrice: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="purchaseDate">Purchase Date</Label>
          <Input
            id="purchaseDate"
            type="date"
            value={formData.purchaseDate}
            onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
            className="date-input-white"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="warrantyExpiry">Warranty Expiry</Label>
          <Input
            id="warrantyExpiry"
            type="date"
            value={formData.warrantyExpiry}
            onChange={(e) => setFormData({ ...formData, warrantyExpiry: e.target.value })}
            className="date-input-white"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="notes">Notes</Label>
        <Input
          id="notes"
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
        />
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Save</Button>
      </div>
    </form>
  );
}
