import { useState, useEffect } from "react";
import { API_BASE_URL } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { staffVenue } from "@/lib/venue";
import { HappyHoursPanel } from "@/components/admin/HappyHoursPanel";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { activitiesAPI, inventoryAPI } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Plus, Edit, Trash2, Package, Settings, Link as LinkIcon, ChevronLeft, ChevronRight, Gamepad2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/types";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { EmptyState, ErrorState, LoadingCards, StatusPill, loadErrorMessage } from "@/components/admin/kit";

export default function Services() {
  const { toast } = useToast();
  const { confirm, ConfirmationDialog } = useConfirmation();
  const [activities, setActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isServiceDialogOpen, setIsServiceDialogOpen] = useState(false);
  const [isInstanceDialogOpen, setIsInstanceDialogOpen] = useState(false);
  const [editingService, setEditingService] = useState<any>(null);
  const [editingInstance, setEditingInstance] = useState<any>(null);
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const [equipmentAssignments, setEquipmentAssignments] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10 });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const activitiesData = await activitiesAPI.getAll();
      setActivities(activitiesData || []);
      setLoadError(null);
    } catch (error: any) {
      console.error("Failed to load services:", error);
      setLoadError(loadErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const loadEquipmentAssignments = async (instanceId: string) => {
    try {
      const assignments = await inventoryAPI.getAssignments({ serviceInstanceId: instanceId, active: true });
      setEquipmentAssignments(assignments || []);
    } catch (error: any) {
      console.error("Failed to load equipment assignments:", error);
    }
  };

  const handleSaveService = async (serviceData: any) => {
    try {
      const url = editingService
        ? `${API_BASE_URL}/activities/${editingService.id}`
        : `${API_BASE_URL}/activities`;

      const method = editingService ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method: method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('authToken')}`,
          ...(staffVenue()?.id && { 'X-Tenant': staffVenue()!.id }),
        },
        body: JSON.stringify(serviceData),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || `Failed to ${editingService ? 'update' : 'create'} service`);
      }

      toast({
        title: "Success",
        description: `Service ${editingService ? 'updated' : 'created'} successfully.`,
      });
      setIsServiceDialogOpen(false);
      setEditingService(null);
      loadData();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to save service.",
        variant: "destructive",
      });
    }
  };

  const handleCreateInstance = async (instanceData: any) => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/activities/${selectedService}/units`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('authToken')}`,
            ...(staffVenue()?.id && { 'X-Tenant': staffVenue()!.id }),
          },
          body: JSON.stringify(instanceData),
        }
      );

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Couldn't add the station");
      }

      toast({
        title: "Success",
        description: "Station added.",
      });
      setIsInstanceDialogOpen(false);
      setEditingInstance(null);
      loadData();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Couldn't save the station.",
        variant: "destructive",
      });
    }
  };

  const handleUpdateInstance = async (instanceId: string, instanceData: any) => {
    try {
      await inventoryAPI.updateServiceInstance(instanceId, instanceData);
      toast({
        title: "Success",
        description: "Station updated.",
      });
      setIsInstanceDialogOpen(false);
      setEditingInstance(null);
      loadData();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Couldn't update the station.",
        variant: "destructive",
      });
    }
  };

  const handleDeleteService = async (serviceId: string) => {
    confirm({
      title: "Delete this activity?",
      description: "This deletes the activity and all its stations. Past sessions are kept.",
      variant: "destructive",
      confirmText: "Delete",
      cancelText: "Cancel",
      onConfirm: async () => {
        try {
          console.log("Confirming delete service:", serviceId);
          await activitiesAPI.delete(serviceId);
          console.log("Service deleted successfully");
          toast({
            title: "Success",
            description: "Service deleted successfully.",
          });
          loadData();
        } catch (error: any) {
          console.error("Failed to delete service:", error);
          toast({
            title: "Error",
            description: error.message || "Failed to delete service.",
            variant: "destructive",
          });
          throw error;
        }
      },
    });
  };

  const handleDeleteInstance = async (instanceId: string) => {
    console.log("handleDeleteInstance called for:", instanceId);
    confirm({
      title: "Delete this station?",
      description: "Players will no longer be able to book it. Past sessions on it are kept.",
      variant: "destructive",
      confirmText: "Delete",
      cancelText: "Cancel",
      onConfirm: async () => {
        try {
          console.log("Confirming delete instance:", instanceId);
          await activitiesAPI.deleteUnit(instanceId);
          console.log("Instance deleted successfully");
          toast({
            title: "Success",
            description: "Station deleted.",
          });

          // Fix: if we are on a page that becomes empty, go back a page
          const totalInstances = activities.reduce((acc, a) => acc + (a.units?.length || 0), 0);
          const totalPages = Math.ceil((totalInstances - 1) / pagination.limit);
          if (pagination.page > totalPages && totalPages > 0) {
            setPagination(prev => ({ ...prev, page: totalPages }));
          }
          loadData();
        } catch (error: any) {
          console.error("Couldn't delete the station.", error);
          toast({
            title: "Error",
            description: error.message || "Couldn't delete the station.",
            variant: "destructive",
          });
          throw error;
        }
      },
    });
  };

  return (
    <>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-sans text-[1.5rem] font-semibold leading-tight tracking-[-0.015em]">Stations & pricing</h1>
            <p className="mt-1 text-sm text-muted-foreground">What you rent out, what it costs, and the stations players can book.</p>
          </div>
          <Dialog open={isServiceDialogOpen} onOpenChange={setIsServiceDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => setEditingService(null)}>
                <Plus className="h-4 w-4" />
                Add activity
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{editingService ? "Edit activity" : "Add an activity"}</DialogTitle>
              </DialogHeader>
              <ServiceForm
                service={editingService}
                onSubmit={handleSaveService}
                onCancel={() => {
                  setIsServiceDialogOpen(false);
                  setEditingService(null);
                }}
              />
            </DialogContent>
          </Dialog>
        </div>

        {!loading && !loadError && activities.length > 0 && (
          <HappyHoursPanel activities={activities.map((a) => ({ id: a.id, name: a.name }))} />
        )}

        {/* Services List */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {loading ? (
            <LoadingCards count={3} className="col-span-full" />
          ) : loadError ? (
            <ErrorState className="col-span-full" message={loadError} onRetry={loadData} />
          ) : activities.length === 0 ? (
            <EmptyState
              className="col-span-full"
              icon={Gamepad2}
              title="Add what you rent out"
              body="Start with an activity like Snooker or PS5: set its price and minimum time, then add each table or console as a station."
              action={
                <Button onClick={() => { setEditingService(null); setIsServiceDialogOpen(true); }}>
                  <Plus />
                  Add your first activity
                </Button>
              }
            />
          ) : (
            activities.map((activity) => (
              <Card key={activity.id} className="flex flex-col">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle>{activity.name}</CardTitle>
                    <Badge variant={activity.enabled ? "default" : "secondary"}>
                      {activity.enabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </div>
                  <CardDescription>{activity.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col">
                  <div className="space-y-2 flex-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Price</span>
                      <span className="font-medium">
                        {formatCurrency(activity.baseRate)} / {activity.pricingType === 'per-minute' ? 'min' : activity.pricingType === 'per-hour' ? 'hr' : 'session'}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Minimum time</span>
                      <span className="font-medium">{activity.minimumDuration} min</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Stations</span>
                      <span className="font-medium">{activity.units?.length || 0}</span>
                    </div>
                    {activity.playerRates?.length > 0 && (
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">By players</span>
                        <span className="tabular text-right font-medium">
                          {activity.playerRates.map((r: any) => `${r.players}: ${formatCurrency(r.rate)}`).join(" · ")}
                        </span>
                      </div>
                    )}
                    {activity.durationDiscounts?.length > 0 && (
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">Long sessions</span>
                        <span className="tabular text-right font-medium">
                          {activity.durationDiscounts.map((d: any) => `${d.minMinutes / 60} hr+ ${d.percent}% off`).join(" · ")}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 shrink-0"
                      onClick={() => {
                        setEditingService(activity);
                        setIsServiceDialogOpen(true);
                      }}
                    >
                      <Edit className="h-4 w-4" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 shrink-0"
                      onClick={() => {
                        setSelectedService(activity.id);
                        setIsInstanceDialogOpen(true);
                        setEditingInstance(null);
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      Add station
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="text-destructive hover:bg-destructive/10 shrink-0"
                      onClick={() => handleDeleteService(activity.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>

        {/* Instances Table */}
        {!loading && !loadError && activities.length > 0 && <Card>
          <CardHeader>
            <CardTitle className="font-sans text-base font-semibold tracking-normal">Stations</CardTitle>
            <CardDescription>Every table, console and rig, and whether it can be booked right now.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Activity</TableHead>
                  <TableHead>Station</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                      <TableCell><Skeleton className="h-6 w-20 rounded-full" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          <Skeleton className="h-8 w-8 rounded-md" />
                          <Skeleton className="h-8 w-8 rounded-md" />
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (() => {
                  const allInstances = activities.flatMap((activity) =>
                    (activity.units || []).map((unit: any) => ({
                      ...unit,
                      activityName: activity.name,
                      parentActivityId: activity.id
                    }))
                  );

                  const startIndex = (pagination.page - 1) * pagination.limit;
                  const paginatedInstances = allInstances.slice(startIndex, startIndex + pagination.limit);
                  const totalPages = Math.ceil(allInstances.length / pagination.limit);

                  if (paginatedInstances.length === 0) {
                    return (
                      <TableRow>
                        <TableCell colSpan={5} className="p-0">
                          <EmptyState
                            compact
                            icon={Gamepad2}
                            title="No stations yet"
                            body="Players can only book stations. Use Add station on an activity above to add your first table or console."
                          />
                        </TableCell>
                      </TableRow>
                    );
                  }

                  return (
                    <>
                      {paginatedInstances.map((unit: any) => (
                        <TableRow key={unit.id}>
                          <TableCell>{unit.activityName}</TableCell>
                          <TableCell className="font-medium">
                            {unit.name}
                            {(unit.label || unit.extraPerHour) && (
                              <span className="ml-2 text-xs font-normal text-muted-foreground">
                                {[unit.label, unit.extraPerHour ? `+${formatCurrency(unit.extraPerHour)}/hr` : null].filter(Boolean).join(" · ")}
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            <StatusPill tone={unit.status === "available" ? "free" : unit.status === "occupied" ? "busy" : "muted"}>
                              {unit.status === "available" ? "Free" : unit.status === "occupied" ? "In use" : "Maintenance"}
                            </StatusPill>
                          </TableCell>
                          <TableCell className="text-muted-foreground">{unit.location || "–"}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={async () => {
                                  setEditingInstance(unit);
                                  setSelectedService(unit.parentActivityId);
                                  setIsInstanceDialogOpen(true);
                                  await loadEquipmentAssignments(unit.id);
                                }}
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-destructive hover:bg-destructive/10"
                                onClick={() => handleDeleteInstance(unit.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                      {/* Pagination UI inside Table context or just below Table */}
                    </>
                  );
                })()}
              </TableBody>
            </Table>

            {/* Pagination Controls */}
            {(() => {
              const allInstances = activities.flatMap((activity) =>
                (activity.units || []).map((unit: any) => ({
                  ...unit,
                }))
              );
              const totalPages = Math.ceil(allInstances.length / pagination.limit);
              const total = allInstances.length;

              if (totalPages <= 1) return null;

              return (
                <div className="flex items-center justify-between pt-4 border-t border-border mt-4">
                  <div className="text-sm text-muted-foreground">
                    Showing {(pagination.page - 1) * pagination.limit + 1} to {Math.min(pagination.page * pagination.limit, total)} of {total} stations
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPagination(prev => ({ ...prev, page: prev.page - 1 }))}
                      disabled={pagination.page === 1}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Button>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                        <Button
                          key={pageNum}
                          variant={pagination.page === pageNum ? "default" : "outline"}
                          size="sm"
                          onClick={() => setPagination(prev => ({ ...prev, page: pageNum }))}
                          className="w-10"
                        >
                          {pageNum}
                        </Button>
                      ))}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPagination(prev => ({ ...prev, page: prev.page + 1 }))}
                      disabled={pagination.page === totalPages}
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>}

        {/* Instance Dialog */}
        <Dialog open={isInstanceDialogOpen} onOpenChange={setIsInstanceDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editingInstance ? "Edit station" : "Add a station"}
              </DialogTitle>
            </DialogHeader>
            <InstanceForm
              instance={editingInstance}
              serviceId={selectedService}
              equipmentAssignments={equipmentAssignments}
              onSubmit={editingInstance ?
                (data: any) => handleUpdateInstance(editingInstance.id, data) :
                handleCreateInstance
              }
              onCancel={() => {
                setIsInstanceDialogOpen(false);
                setEditingInstance(null);
                setEquipmentAssignments([]);
              }}
            />
          </DialogContent>
        </Dialog>
      </div>
      <ConfirmationDialog />
    </>
  );
}

function ServiceForm({ service, onSubmit, onCancel }: any) {
  const [formData, setFormData] = useState({
    type: service?.type || "",
    name: service?.name || "",
    description: service?.description || "",
    pricingType: service?.pricingType || "per-minute",
    baseRate: service?.baseRate || 0,
    minimumDuration: service?.minimumDuration || 30,
    duration: service?.duration || undefined,
    bufferTime: service?.bufferTime || 5,
    enabled: service?.enabled !== undefined ? service.enabled : true,
    // One per line in the form; sent as lists (shown to players on the venue page and booking screen)
    features: (service?.features || []).join("\n"),
    games: (service?.games || []).join("\n"),
  });
  // Rate card. The API lists 1 player at the base rate; only extra counts are edited here.
  const [playerRates, setPlayerRates] = useState<{ players: string; rate: string }[]>(
    (service?.playerRates || []).filter((r: any) => r.players > 1).map((r: any) => ({ players: String(r.players), rate: String(r.rate) }))
  );
  const [discounts, setDiscounts] = useState<{ hours: string; percent: string }[]>(
    (service?.durationDiscounts || []).map((d: any) => ({ hours: String(d.minMinutes / 60), percent: String(d.percent) }))
  );
  const unitWord = formData.pricingType === "per-hour" ? "hour" : formData.pricingType === "per-minute" ? "minute" : "session";

  const lines = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      ...formData,
      features: lines(formData.features),
      games: lines(formData.games),
      playerRates: playerRates.filter((r) => r.players || r.rate).map((r) => ({ players: Number(r.players), rate: Number(r.rate) })),
      durationDiscounts: discounts
        .filter((d) => d.hours || d.percent)
        .map((d) => ({ minMinutes: Math.round(Number(d.hours) * 60), percent: Number(d.percent) })),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="type">Type *</Label>
        <Input
          id="type"
          value={formData.type}
          onChange={(e) => setFormData({ ...formData, type: e.target.value })}
          placeholder="e.g., snooker-standard, playstation"
          required
        />
      </div>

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
        <Label htmlFor="description">Description</Label>
        <Input
          id="description"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="pricingType">Pricing Type *</Label>
          <Select
            value={formData.pricingType}
            onValueChange={(value) => setFormData({ ...formData, pricingType: value })}
            required
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="per-minute">Per Minute</SelectItem>
              <SelectItem value="per-hour">Per Hour</SelectItem>
              <SelectItem value="fixed-duration">Fixed Duration</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="baseRate">Base Rate (₹) *</Label>
          <Input
            id="baseRate"
            type="number"
            value={formData.baseRate}
            onChange={(e) => setFormData({ ...formData, baseRate: Number(e.target.value) })}
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="minimumDuration">Minimum Duration (min) *</Label>
          <Input
            id="minimumDuration"
            type="number"
            value={formData.minimumDuration}
            onChange={(e) => setFormData({ ...formData, minimumDuration: Number(e.target.value) })}
            required
          />
        </div>
        {formData.pricingType === "fixed-duration" && (
          <div className="space-y-2">
            <Label htmlFor="duration">Duration (min)</Label>
            <Input
              id="duration"
              type="number"
              value={formData.duration || ""}
              onChange={(e) => setFormData({ ...formData, duration: Number(e.target.value) })}
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="bufferTime">Buffer Time (min) *</Label>
          <Input
            id="bufferTime"
            type="number"
            value={formData.bufferTime}
            onChange={(e) => setFormData({ ...formData, bufferTime: Number(e.target.value) })}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="enabled">Status</Label>
          <Select
            value={formData.enabled ? "enabled" : "disabled"}
            onValueChange={(value) => setFormData({ ...formData, enabled: value === "enabled" })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="enabled">Enabled</SelectItem>
              <SelectItem value="disabled">Disabled</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-border p-3">
        <div className="flex items-center justify-between gap-2">
          <Label>Price by number of players</Label>
          <Button type="button" variant="ghost" size="sm" onClick={() => setPlayerRates([...playerRates, { players: String((Number(playerRates.at(-1)?.players) || 1) + 1), rate: "" }])}>
            <Plus className="h-3.5 w-3.5" />
            Add
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Optional. 1 player pays {formatCurrency(Number(formData.baseRate) || 0)} per {unitWord} (the price above). Add other counts, e.g. 2 controllers ₹300, 4 controllers ₹500. Players can only pick the counts you list.
        </p>
        {playerRates.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              type="number" min={2} max={10} inputMode="numeric" aria-label="Players" className="h-9 w-20"
              value={r.players} onChange={(e) => setPlayerRates(playerRates.map((x, j) => (j === i ? { ...x, players: e.target.value } : x)))}
            />
            <span className="text-sm text-muted-foreground">players</span>
            <span className="ml-2 text-sm text-muted-foreground">₹</span>
            <Input
              type="number" min={0} inputMode="decimal" aria-label="Price" className="h-9 w-28"
              value={r.rate} onChange={(e) => setPlayerRates(playerRates.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)))}
            />
            <span className="text-sm text-muted-foreground">per {unitWord}</span>
            <Button type="button" variant="ghost" size="icon" className="ml-auto h-8 w-8" aria-label="Remove" onClick={() => setPlayerRates(playerRates.filter((_, j) => j !== i))}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </div>

      <div className="space-y-2 rounded-lg border border-border p-3">
        <div className="flex items-center justify-between gap-2">
          <Label>Longer-session discounts</Label>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDiscounts([...discounts, { hours: String((Number(discounts.at(-1)?.hours) || 2) + 1), percent: "" }])}>
            <Plus className="h-3.5 w-3.5" />
            Add
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Optional. E.g. 3 hours or more: 10% off. The biggest one reached applies.</p>
        {discounts.map((d, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              type="number" min={0.5} step={0.5} inputMode="decimal" aria-label="Hours" className="h-9 w-20"
              value={d.hours} onChange={(e) => setDiscounts(discounts.map((x, j) => (j === i ? { ...x, hours: e.target.value } : x)))}
            />
            <span className="text-sm text-muted-foreground">hours or more:</span>
            <Input
              type="number" min={1} max={90} inputMode="numeric" aria-label="Percent off" className="h-9 w-20"
              value={d.percent} onChange={(e) => setDiscounts(discounts.map((x, j) => (j === i ? { ...x, percent: e.target.value } : x)))}
            />
            <span className="text-sm text-muted-foreground">% off</span>
            <Button type="button" variant="ghost" size="icon" className="ml-auto h-8 w-8" aria-label="Remove" onClick={() => setDiscounts(discounts.filter((_, j) => j !== i))}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <Label htmlFor="features">Setup details</Label>
        <Textarea
          id="features"
          rows={3}
          value={formData.features}
          onChange={(e) => setFormData({ ...formData, features: e.target.value })}
          placeholder={"RTX 4060\n240Hz monitor\n2 controllers per station"}
        />
        <p className="text-xs text-muted-foreground">One per line. Players see these on your venue page and when booking.</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="games">Games</Label>
        <Textarea
          id="games"
          rows={5}
          value={formData.games}
          onChange={(e) => setFormData({ ...formData, games: e.target.value })}
          placeholder={"EA Sports FC 26\nGTA V\nTekken 8"}
        />
        <p className="text-xs text-muted-foreground">
          One per line{formData.games.trim() ? ` (${lines(formData.games).length} listed)` : ""}. Players can search this list.
        </p>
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

function InstanceForm({ instance, serviceId, equipmentAssignments, onSubmit, onCancel }: any) {
  const [formData, setFormData] = useState({
    name: instance?.name || "",
    status: instance?.status || "available",
    location: instance?.location || "",
    notes: instance?.notes || "",
    label: instance?.label || "",
    extraPerHour: instance?.extraPerHour ? String(instance.extraPerHour) : "",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="name">Instance Name *</Label>
        <Input
          id="name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          required
        />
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
              <SelectItem value="available">Available</SelectItem>
              <SelectItem value="occupied">Occupied</SelectItem>
              <SelectItem value="maintenance">Maintenance</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="location">Location</Label>
          <Input
            id="location"
            value={formData.location}
            onChange={(e) => setFormData({ ...formData, location: e.target.value })}
            placeholder="e.g., Zone A, Floor 1"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="unit-label">Label for players</Label>
          <Input
            id="unit-label"
            value={formData.label}
            maxLength={40}
            onChange={(e) => setFormData({ ...formData, label: e.target.value })}
            placeholder="e.g., Private room, 240Hz"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="unit-extra">Extra per hour (₹)</Label>
          <Input
            id="unit-extra"
            type="number"
            min={0}
            inputMode="decimal"
            value={formData.extraPerHour}
            onChange={(e) => setFormData({ ...formData, extraPerHour: e.target.value })}
            placeholder="0"
          />
        </div>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">For premium stations: added to the activity's price for every hour played here.</p>

      <div className="space-y-2">
        <Label htmlFor="notes">Notes</Label>
        <Input
          id="notes"
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
        />
      </div>

      {equipmentAssignments.length > 0 && (
        <div className="space-y-2">
          <Label>Assigned Equipment</Label>
          <div className="border rounded-lg p-3 space-y-2">
            {equipmentAssignments.map((assignment: any) => (
              <div key={assignment.id} className="flex items-center justify-between text-sm">
                <span>{assignment.inventoryItem?.name || 'N/A'}</span>
                <Badge variant="outline">{assignment.inventoryItem?.sku || 'N/A'}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Save</Button>
      </div>
    </form>
  );
}
