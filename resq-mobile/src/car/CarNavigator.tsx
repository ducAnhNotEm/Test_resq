import React, { useState } from 'react';
import { createNativeStackNavigator, NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { SosHoldModal } from '../components/SosHoldModal';
import { PlaceDetailScreen } from '../screens/places/PlaceDetailScreen';
import { CrashDetectionScreen } from '../screens/resos/CrashDetectionScreen';
import { SosAlertScreen } from '../screens/resos/SosAlertScreen';
import { ReMapsNavigationScreen } from '../screens/remaps/ReMapsNavigationScreen';
import { EmergencyContactsScreen } from '../screens/settings/EmergencyContactsScreen';
import { QBinAssistantScreen } from '../screens/settings/QBinAssistantScreen';
import { PersonalInfoScreen } from '../screens/account/PersonalInfoScreen';
import { VehicleManagementScreen } from '../screens/account/VehicleManagementScreen';
import { SavedPlacesScreen } from '../screens/account/SavedPlacesScreen';
import { ActivityHistoryScreen } from '../screens/account/ActivityHistoryScreen';
import { AboutScreen } from '../screens/info/AboutScreen';
import { HelpCenterScreen } from '../screens/info/HelpCenterScreen';
import { PolicyDetailScreen, TermsScreen } from '../screens/info/TermsScreen';
import { NotificationsScreen } from '../screens/notifications/NotificationsScreen';
import { FuelPricesScreen } from '../screens/fuel/FuelPricesScreen';
import { NewsScreen } from '../screens/news/NewsScreen';
import { NewsDetailScreen } from '../screens/news/NewsDetailScreen';
import type { PlaceCategory } from '../services/api';
import type { RootStackParamList } from '../types';
import { CarShellLayout, type CarTabKey } from './CarShellLayout';
import { CarHomeScreen } from './CarHomeScreen';
import { CarMapScreen } from './CarMapScreen';
import { CarQBinScreen } from './CarQBinScreen';
import { CarSettingsScreen } from './CarSettingsScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

const CarShellScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState<CarTabKey>('home');
  const [mapCategory, setMapCategory] = useState<PlaceCategory | null>(null);

  const handleNavigateTab = (tab: CarTabKey, cat?: PlaceCategory) => {
    if (tab === 'map') {
      setMapCategory(cat ?? null);
    }
    setActiveTab(tab);
  };

  return (
    <CarShellLayout activeTab={activeTab} onSelectTab={(t) => handleNavigateTab(t)}>
      {activeTab === 'home' ? <CarHomeScreen onNavigateTab={handleNavigateTab} /> : null}
      {activeTab === 'map' ? <CarMapScreen initialCategory={mapCategory} /> : null}
      {activeTab === 'qbin' ? <CarQBinScreen /> : null}
      {activeTab === 'settings' ? <CarSettingsScreen /> : null}
    </CarShellLayout>
  );
};

export const CarNavigator: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return (
    <>
      <Stack.Navigator
        initialRouteName="MainTabs"
        screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
      >
        <Stack.Screen name="MainTabs" component={CarShellScreen} />
        <Stack.Screen name="PlaceDetail" component={PlaceDetailScreen} />
        <Stack.Screen name="CrashDetection" component={CrashDetectionScreen} />
        <Stack.Screen
          name="SosAlert"
          component={SosAlertScreen}
          options={{ gestureEnabled: false, animation: 'fade' }}
        />
        <Stack.Screen name="ReMapsNavigation" component={ReMapsNavigationScreen} />
        <Stack.Screen name="EmergencyContacts" component={EmergencyContactsScreen} />
        <Stack.Screen name="QBinAssistant" component={QBinAssistantScreen} />
        <Stack.Screen name="PersonalInfo" component={PersonalInfoScreen} />
        <Stack.Screen name="VehicleManagement" component={VehicleManagementScreen} />
        <Stack.Screen name="SavedPlaces" component={SavedPlacesScreen} />
        <Stack.Screen name="ActivityHistory" component={ActivityHistoryScreen} />
        <Stack.Screen name="About" component={AboutScreen} />
        <Stack.Screen name="HelpCenter" component={HelpCenterScreen} />
        <Stack.Screen name="Terms" component={TermsScreen} />
        <Stack.Screen name="PolicyDetail" component={PolicyDetailScreen} />
        <Stack.Screen name="Notifications" component={NotificationsScreen} />
        <Stack.Screen name="FuelPrices" component={FuelPricesScreen} />
        <Stack.Screen name="News" component={NewsScreen} />
        <Stack.Screen name="NewsDetail" component={NewsDetailScreen} />
      </Stack.Navigator>

      <SosHoldModal
        onCompleteSos={() => navigation.navigate('SosAlert', { source: 'hold' })}
        onSimulateCrash={() => navigation.navigate('CrashDetection', { autoDispatched: false })}
      />
    </>
  );
};
